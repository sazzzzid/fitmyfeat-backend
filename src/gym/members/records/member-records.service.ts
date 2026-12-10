import { createReadStream } from 'node:fs';
import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  StreamableFile,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { PrismaService } from '../../../infrastructure/persistence/prisma/prisma.service.js';
import { StaffService } from '../../staff/staff.service.js';
import { SubscriptionsService } from '../../../platform/subscriptions/subscription-lifecycle/module/public.js';
import { documentFile, documentPath, removeMemberDocument, writeMemberDocument, type DocumentFile } from './member-documents.js';
import { allocateMemberCode, presentMemberCode } from './member-code.js';
import {
  DOCUMENT_INVALID,
  DOCUMENT_LIMIT,
  DOCUMENT_LIMIT_COUNT,
  DOCUMENT_NOT_FOUND,
  TRANSFER_UNAVAILABLE,
  csvCell,
  parseAccountStatus,
  parseImport,
  parseNoteBody,
} from './member-record-rules.js';
import { reportedStatus } from '../../memberships/membership-state.js';
import { paiseToRupees } from '../member-values.js';

const GYM_NOT_ACTIVE = 'Member management requires an active gym';
const MEMBER_NOT_FOUND = 'Member was not found';
const MEMBER_LEFT = 'Member has left';
const EXPORT_LIMIT = 1000;

@Injectable()
export class MemberRecordsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly staff: StaffService,
    private readonly subscriptions: SubscriptionsService,
  ) {}

  async profile(callerId: string, memberId: string) {
    const gymId = await this.activeGym(callerId);
    return this.present(gymId, memberId);
  }

  async setStatus(callerId: string, memberId: string, status: unknown) {
    const accountStatus = parseAccountStatus(status);
    const gymId = await this.activeGym(callerId);
    const member = await this.requireMember(gymId, memberId);
    this.rejectLeft(member.leftAt);
    if (member.accountStatus !== accountStatus) {
      await this.prisma.$transaction([
        this.prisma.member.update({ where: { id: member.id }, data: { accountStatus } }),
        this.prisma.memberActivity.create({
          data: { gymId, memberId: member.id, kind: 'status', label: accountStatus },
        }),
      ]);
    }
    return this.present(gymId, member.id);
  }

  async addNote(callerId: string, memberId: string, body: object) {
    const text = parseNoteBody((body as { body?: unknown }).body);
    const gymId = await this.activeGym(callerId);
    const member = await this.requireMember(gymId, memberId);
    this.rejectLeft(member.leftAt);
    const note = await this.prisma.memberNote.create({
      data: { gymId, memberId: member.id, body: text },
    });
    await this.prisma.memberActivity.create({
      data: { gymId, memberId: member.id, kind: 'note', label: 'Internal note' },
    });
    return { id: note.id, body: note.body, createdAt: note.createdAt.toISOString() };
  }

  async addDocument(callerId: string, memberId: string, file: DocumentFile | undefined) {
    const parsed = documentFile(file);
    if (!parsed || !file) {
      throw new BadRequestException(DOCUMENT_INVALID);
    }
    const gymId = await this.activeGym(callerId);
    const member = await this.requireMember(gymId, memberId);
    this.rejectLeft(member.leftAt);
    const count = await this.prisma.memberDocument.count({ where: { memberId: member.id } });
    if (count >= DOCUMENT_LIMIT_COUNT) {
      throw new ConflictException(DOCUMENT_LIMIT);
    }
    const id = randomUUID();
    const storedName = await writeMemberDocument(id, parsed.extension, file.buffer);
    const document = await this.prisma.memberDocument.create({
      data: {
        id,
        gymId,
        memberId: member.id,
        fileName: parsed.fileName,
        contentType: parsed.contentType,
        sizeBytes: file.size,
        storedName,
      },
    });
    await this.prisma.memberActivity.create({
      data: { gymId, memberId: member.id, kind: 'document', label: parsed.fileName },
    });
    return {
      id: document.id,
      fileName: document.fileName,
      contentType: document.contentType,
      sizeBytes: document.sizeBytes,
    };
  }

  async openDocument(callerId: string, memberId: string, documentId: string) {
    const gymId = await this.activeGym(callerId);
    await this.requireMember(gymId, memberId);
    if (!isUUID(documentId)) {
      throw new NotFoundException(DOCUMENT_NOT_FOUND);
    }
    const document = await this.prisma.memberDocument.findFirst({
      where: { id: documentId, memberId, gymId },
    });
    if (!document) {
      throw new NotFoundException(DOCUMENT_NOT_FOUND);
    }
    return new StreamableFile(createReadStream(documentPath(document.storedName)), {
      type: document.contentType,
      disposition: `attachment; filename="${document.fileName.replaceAll('"', '')}"`,
    });
  }

  async deleteDocument(callerId: string, memberId: string, documentId: string) {
    const gymId = await this.activeGym(callerId);
    const member = await this.requireMember(gymId, memberId);
    this.rejectLeft(member.leftAt);
    if (!isUUID(documentId)) {
      throw new NotFoundException(DOCUMENT_NOT_FOUND);
    }
    const document = await this.prisma.memberDocument.findFirst({
      where: { id: documentId, memberId, gymId },
    });
    if (!document) {
      throw new NotFoundException(DOCUMENT_NOT_FOUND);
    }
    await this.prisma.memberDocument.delete({ where: { id: document.id } });
    await removeMemberDocument(document.storedName);
    return { deleted: true };
  }

  async transfer(callerId: string, memberId: string, body: object) {
    const branchId = (body as { branchId?: unknown }).branchId;
    if (typeof branchId !== 'string' || !isUUID(branchId)) {
      throw new NotFoundException('Branch was not found');
    }
    const gymId = await this.activeGym(callerId);
    const member = await this.requireMember(gymId, memberId);
    this.rejectLeft(member.leftAt);
    const branchCount = await this.prisma.gymBranch.count({ where: { gymId } });
    if (branchCount === 0) {
      throw new ConflictException(TRANSFER_UNAVAILABLE);
    }
    const branch = await this.prisma.gymBranch.findFirst({ where: { id: branchId, gymId } });
    if (!branch) {
      throw new NotFoundException('Branch was not found');
    }
    if (member.branchId !== branch.id) {
      await this.prisma.$transaction([
        this.prisma.member.update({ where: { id: member.id }, data: { branchId: branch.id } }),
        this.prisma.memberActivity.create({
          data: { gymId, memberId: member.id, kind: 'transfer', label: branch.name },
        }),
      ]);
    }
    return this.present(gymId, member.id);
  }

  async history(callerId: string, memberId: string) {
    const gymId = await this.activeGym(callerId);
    const member = await this.prisma.member.findFirst({
      where: { id: isUUID(memberId) ? memberId : '00000000-0000-0000-0000-000000000000', gymId },
      include: {
        payments: { include: { product: { select: { name: true } } }, orderBy: { createdAt: 'desc' }, take: 20 },
        activities: { orderBy: { createdAt: 'desc' }, take: 30 },
      },
    });
    if (!member || !isUUID(memberId)) {
      throw new NotFoundException(MEMBER_NOT_FOUND);
    }
    const events = [
      { kind: 'registered', label: member.fullName, createdAt: member.createdAt.toISOString() },
      ...(member.leftAt
        ? [{ kind: 'left', label: 'Member left', createdAt: member.leftAt.toISOString() }]
        : []),
      ...member.payments.map((payment) => ({
        kind: 'membership',
        label: `${payment.action} ${payment.product.name}`,
        createdAt: payment.createdAt.toISOString(),
      })),
      ...member.activities.map((activity) => ({
        kind: activity.kind,
        label: activity.label,
        createdAt: activity.createdAt.toISOString(),
      })),
    ];
    events.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    return { events: events.slice(0, 50) };
  }

  async importMembers(callerId: string, body: object) {
    const rows = parseImport(body);
    const gymId = await this.activeGym(callerId);
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "gyms" WHERE "id" = ${gymId}::uuid FOR UPDATE`;
      const entitlements = await this.subscriptions.entitlementsForGym(gymId, now, tx);
      const count = await tx.member.count({ where: { gymId, leftAt: null } });
      if (entitlements.maxMembers !== null && count + rows.length > entitlements.maxMembers) {
        throw new ConflictException('Member limit reached');
      }
      for (const row of rows) {
        if (!row.allowDuplicateContact) {
          const existing = await tx.member.findFirst({
            where: { gymId, contact: row.contact },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          });
          if (existing) {
            throw new ConflictException(`Contact is already used by ${existing.fullName}`);
          }
        }
        await tx.member.create({
          data: {
            gymId,
            fullName: row.fullName,
            contact: row.contact,
            gender: row.gender,
            notes: row.notes,
            tags: row.tags,
            memberCode: await allocateMemberCode(tx, gymId),
          },
        });
      }
    });
    return { imported: rows.length };
  }

  async exportMembers(callerId: string, accountStatus?: string) {
    const gymId = await this.activeGym(callerId);
    const status = accountStatus === undefined ? undefined : parseAccountStatus(accountStatus);
    const members = await this.prisma.member.findMany({
      where: { gymId, ...(status ? { accountStatus: status } : {}), leftAt: null },
      include: { membership: true, branch: { select: { name: true } } },
      orderBy: [{ memberCode: 'asc' }, { id: 'asc' }],
      take: EXPORT_LIMIT,
    });
    const now = new Date();
    const lines = [
      'id,memberCode,fullName,contact,gender,accountStatus,tags,branch,membershipStatus,productName',
      ...members.map((member) =>
        [
          member.id,
          presentMemberCode(member.memberCode),
          member.fullName,
          member.contact ?? '',
          member.gender ?? '',
          member.accountStatus,
          member.tags.join('|'),
          member.branch?.name ?? '',
          member.membership ? reportedStatus(member.membership, now) : '',
          member.membership?.productName ?? '',
        ]
          .map((value) => csvCell(value))
          .join(','),
      ),
    ];
    return lines.join('\n');
  }

  private async present(gymId: string, memberId: string) {
    const member = await this.prisma.member.findFirst({
      where: { id: isUUID(memberId) ? memberId : '00000000-0000-0000-0000-000000000000', gymId },
      include: {
        membership: true,
        branch: { select: { id: true, name: true } },
        documents: { orderBy: { createdAt: 'desc' }, take: DOCUMENT_LIMIT_COUNT },
        noteEntries: { orderBy: { createdAt: 'desc' }, take: 20 },
      },
    });
    if (!member || !isUUID(memberId)) {
      throw new NotFoundException(MEMBER_NOT_FOUND);
    }
    return {
      id: member.id,
      fullName: member.fullName,
      contact: member.contact,
      gender: member.gender,
      notes: member.notes,
      leftAt: member.leftAt?.toISOString() ?? null,
      createdAt: member.createdAt.toISOString(),
      accountStatus: member.accountStatus,
      tags: member.tags,
      imageValue: member.imageValue,
      memberCode: presentMemberCode(member.memberCode),
      branch: member.branch,
      membership: member.membership
        ? {
            id: member.membership.id,
            status: reportedStatus(member.membership, new Date()),
            productId: member.membership.productId,
            productName: member.membership.productName,
            price: paiseToRupees(member.membership.pricePaise),
            durationDays: member.membership.durationDays,
            currentPeriodStart: member.membership.currentPeriodStart.toISOString(),
            currentPeriodEnd: member.membership.currentPeriodEnd.toISOString(),
            frozenAt: member.membership.frozenAt?.toISOString() ?? null,
          }
        : null,
      documents: member.documents.map((document) => ({
        id: document.id,
        fileName: document.fileName,
        contentType: document.contentType,
        sizeBytes: document.sizeBytes,
        createdAt: document.createdAt.toISOString(),
      })),
      entries: member.noteEntries.map((note) => ({
        id: note.id,
        body: note.body,
        createdAt: note.createdAt.toISOString(),
      })),
    };
  }

  private async requireMember(gymId: string, memberId: string) {
    if (!isUUID(memberId)) {
      throw new NotFoundException(MEMBER_NOT_FOUND);
    }
    const member = await this.prisma.member.findFirst({ where: { id: memberId, gymId } });
    if (!member) {
      throw new NotFoundException(MEMBER_NOT_FOUND);
    }
    return member;
  }

  private rejectLeft(leftAt: Date | null) {
    if (leftAt) {
      throw new ConflictException(MEMBER_LEFT);
    }
  }

  private async activeGym(callerId: string): Promise<string> {
    const gym = await this.staff.gymForCaller(callerId);
    if (gym.status !== 'active') {
      throw new ConflictException(GYM_NOT_ACTIVE);
    }
    return gym.id;
  }
}

