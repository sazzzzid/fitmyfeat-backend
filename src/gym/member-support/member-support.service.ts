import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import { StaffService } from '../staff/staff.service.js';
import {
  KINDS,
  parseFeedback,
  parseIssue,
  parseIssueUpdate,
  parseNote,
  parseNotice,
  parseResolution,
  parseTrainerMessage,
  SUPPORT_INVALID,
} from './member-support-rules.js';

const GYM_NOT_ACTIVE = 'Member support requires an active gym';
const ISSUE_NOT_FOUND = 'Ticket was not found';
const ISSUE_CLOSED = 'Ticket is closed';
const FEEDBACK_NOT_FOUND = 'Feedback was not found';
const FEEDBACK_REVIEWED = 'Feedback is already reviewed';
const NOTICE_NOT_FOUND = 'Announcement was not found';
const MEMBER_NOT_FOUND = 'Member was not found';
const MEMBER_LEFT = 'Member has left';
const STAFF_NOT_FOUND = 'Staff member was not found';
const STAFF_DISABLED = 'Staff account is disabled';
const NOT_TRAINER = 'Staff is not a trainer';
const STATUSES = ['open', 'in_progress', 'resolved', 'closed'];

@Injectable()
export class MemberSupportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly staff: StaffService,
  ) {}

  async issues(callerId: string, status?: string, kind?: string) {
    const gymId = await this.activeGym(callerId);
    if (status !== undefined && !STATUSES.includes(status)) throw new BadRequestException(SUPPORT_INVALID);
    if (kind !== undefined && !(KINDS as readonly string[]).includes(kind)) throw new BadRequestException(SUPPORT_INVALID);
    const rows = await this.prisma.memberIssue.findMany({
      where: { gymId, ...(status ? { status } : {}), ...(kind ? { kind } : {}) },
      include: { member: { select: { fullName: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return { tickets: rows.map(presentIssue) };
  }

  async addIssue(callerId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const values = parseIssue(body);
    await this.member(gymId, values.memberId);
    const row = await this.prisma.memberIssue.create({ data: { gymId, ...values }, include: { member: { select: { fullName: true } } } });
    return presentIssue(row);
  }

  async issue(callerId: string, issueId: string) {
    const gymId = await this.activeGym(callerId);
    const row = await this.prisma.memberIssue.findFirst({
      where: { id: this.uuid(issueId, ISSUE_NOT_FOUND), gymId },
      include: { member: { select: { fullName: true } }, notes: { orderBy: { createdAt: 'desc' }, take: 20 } },
    });
    if (!row) throw new NotFoundException(ISSUE_NOT_FOUND);
    return { ...presentIssue(row), notes: row.notes.map(presentNote) };
  }

  async updateIssue(callerId: string, issueId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const issue = await this.openIssue(gymId, issueId);
    const values = parseIssueUpdate(body);
    const row = await this.prisma.memberIssue.update({
      where: { id: issue.id },
      data: values,
      include: { member: { select: { fullName: true } } },
    });
    return presentIssue(row);
  }

  async resolve(callerId: string, issueId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const issue = await this.openIssue(gymId, issueId);
    const values = parseResolution(body);
    const row = await this.prisma.memberIssue.update({
      where: { id: issue.id },
      data: { status: 'resolved', resolution: values.resolution, resolvedAt: new Date() },
      include: { member: { select: { fullName: true } } },
    });
    return presentIssue(row);
  }

  async addNote(callerId: string, issueId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const issue = await this.openIssue(gymId, issueId);
    const values = parseNote(body);
    return presentNote(await this.prisma.memberIssueNote.create({ data: { issueId: issue.id, body: values.body } }));
  }

  async feedback(callerId: string) {
    const gymId = await this.activeGym(callerId);
    const rows = await this.prisma.memberFeedback.findMany({
      where: { gymId },
      include: { member: { select: { fullName: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return { feedback: rows.map(presentFeedback) };
  }

  async addFeedback(callerId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const values = parseFeedback(body);
    await this.member(gymId, values.memberId);
    const row = await this.prisma.memberFeedback.create({ data: { gymId, ...values }, include: { member: { select: { fullName: true } } } });
    return presentFeedback(row);
  }

  async reviewFeedback(callerId: string, feedbackId: string) {
    const gymId = await this.activeGym(callerId);
    const row = await this.prisma.memberFeedback.findFirst({
      where: { id: this.uuid(feedbackId, FEEDBACK_NOT_FOUND), gymId },
      include: { member: { select: { fullName: true } } },
    });
    if (!row) throw new NotFoundException(FEEDBACK_NOT_FOUND);
    if (row.status === 'reviewed') throw new ConflictException(FEEDBACK_REVIEWED);
    return presentFeedback(await this.prisma.memberFeedback.update({
      where: { id: row.id },
      data: { status: 'reviewed' },
      include: { member: { select: { fullName: true } } },
    }));
  }

  async trainerMessages(callerId: string) {
    const gymId = await this.activeGym(callerId);
    const rows = await this.prisma.trainerMessage.findMany({
      where: { gymId },
      include: { staff: { select: { fullName: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return { messages: rows.map(presentMessage) };
  }

  async addTrainerMessage(callerId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const values = parseTrainerMessage(body);
    const trainer = await this.prisma.staffMember.findFirst({ where: { id: this.uuid(values.staffId, STAFF_NOT_FOUND), gymId } });
    if (!trainer) throw new NotFoundException(STAFF_NOT_FOUND);
    if (trainer.disabledAt) throw new ConflictException(STAFF_DISABLED);
    if (trainer.title !== 'trainer') throw new ConflictException(NOT_TRAINER);
    const row = await this.prisma.trainerMessage.create({
      data: { gymId, staffId: trainer.id, body: values.body, delivery: 'recorded', sent: false },
      include: { staff: { select: { fullName: true } } },
    });
    return presentMessage(row);
  }

  async notices(callerId: string) {
    const gymId = await this.activeGym(callerId);
    const rows = await this.prisma.gymNotice.findMany({ where: { gymId }, orderBy: { createdAt: 'desc' }, take: 50 });
    return { announcements: rows.map(presentNotice) };
  }

  async addNotice(callerId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const values = parseNotice(body, false);
    return presentNotice(await this.prisma.gymNotice.create({
      data: { gymId, title: values.title!, body: values.body!, published: values.published ?? false },
    }));
  }

  async updateNotice(callerId: string, noticeId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const notice = await this.prisma.gymNotice.findFirst({ where: { id: this.uuid(noticeId, NOTICE_NOT_FOUND), gymId } });
    if (!notice) throw new NotFoundException(NOTICE_NOT_FOUND);
    return presentNotice(await this.prisma.gymNotice.update({ where: { id: notice.id }, data: parseNotice(body, true) }));
  }

  private async openIssue(gymId: string, issueId: string) {
    const row = await this.prisma.memberIssue.findFirst({ where: { id: this.uuid(issueId, ISSUE_NOT_FOUND), gymId } });
    if (!row) throw new NotFoundException(ISSUE_NOT_FOUND);
    if (row.status === 'resolved' || row.status === 'closed') throw new ConflictException(ISSUE_CLOSED);
    return row;
  }

  private async member(gymId: string, memberId: string) {
    const row = await this.prisma.member.findFirst({ where: { id: memberId, gymId } });
    if (!row) throw new NotFoundException(MEMBER_NOT_FOUND);
    if (row.leftAt) throw new ConflictException(MEMBER_LEFT);
    return row;
  }

  private uuid(value: string, message: string) {
    if (!isUUID(value)) throw new NotFoundException(message);
    return value;
  }

  private async activeGym(callerId: string) {
    const gym = await this.staff.gymForCaller(callerId);
    if (gym.status !== 'active') throw new ConflictException(GYM_NOT_ACTIVE);
    return gym.id;
  }
}

function presentIssue(row: {
  id: string; memberId: string; kind: string; subject: string; body: string; priority: string; status: string;
  resolution: string | null; resolvedAt: Date | null; createdAt: Date; member: { fullName: string };
}) {
  return {
    id: row.id,
    memberId: row.memberId,
    fullName: row.member.fullName,
    kind: row.kind,
    subject: row.subject,
    body: row.body,
    priority: row.priority,
    status: row.status,
    resolution: row.resolution,
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function presentNote(row: { id: string; body: string; createdAt: Date }) {
  return { id: row.id, body: row.body, createdAt: row.createdAt.toISOString() };
}

function presentFeedback(row: { id: string; memberId: string; rating: number; body: string; status: string; createdAt: Date; member: { fullName: string } }) {
  return { id: row.id, memberId: row.memberId, fullName: row.member.fullName, rating: row.rating, body: row.body, status: row.status, createdAt: row.createdAt.toISOString() };
}

function presentMessage(row: { id: string; staffId: string; body: string; delivery: string; sent: boolean; createdAt: Date; staff: { fullName: string } }) {
  return { id: row.id, staffId: row.staffId, fullName: row.staff.fullName, body: row.body, delivery: row.delivery, sent: row.sent, createdAt: row.createdAt.toISOString() };
}

function presentNotice(row: { id: string; title: string; body: string; published: boolean; createdAt: Date }) {
  return { id: row.id, title: row.title, body: row.body, published: row.published, createdAt: row.createdAt.toISOString() };
}
