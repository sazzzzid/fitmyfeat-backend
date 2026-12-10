import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { isUniqueViolation } from '../../infrastructure/persistence/prisma/prisma-error.js';
import { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import { StaffService } from '../staff/staff.service.js';
import {
  CANCELLATION_CLOSED,
  CANCELLATION_NOT_FOUND,
  CANCELLATION_OPEN,
  NOT_DOWNGRADE,
  NOT_UPGRADE,
  parseCancellationReason,
  parseExtensionDays,
} from './membership-rules.js';
import { addDays, reportedStatus } from './membership-state.js';
import { paiseToRupees } from '../members/member-values.js';
import { MembersService } from '../members/members.service.js';

const GYM_NOT_ACTIVE = 'Member management requires an active gym';
const MEMBER_NOT_FOUND = 'Member was not found';
const MEMBER_LEFT = 'Member has left';
const NO_MEMBERSHIP = 'Member has no membership';
const FROZEN = 'Membership is frozen';

@Injectable()
export class MembershipRecordsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly staff: StaffService,
    private readonly members: MembersService,
  ) {}

  async extend(callerId: string, memberId: string, body: object) {
    const days = parseExtensionDays((body as { days?: unknown }).days);
    const gymId = await this.activeGym(callerId);
    const member = await this.requireMember(gymId, memberId);
    const membership = this.requireOpenMembership(member);
    if (membership.status === 'frozen') {
      throw new ConflictException(FROZEN);
    }
    const now = new Date();
    const inEffect = membership.currentPeriodEnd.getTime() > now.getTime();
    const currentPeriodStart = inEffect ? membership.currentPeriodStart : now;
    const currentPeriodEnd = addDays(inEffect ? membership.currentPeriodEnd : now, days);
    await this.prisma.$transaction([
      this.prisma.membership.update({
        where: { id: membership.id },
        data: { currentPeriodStart, currentPeriodEnd, status: 'active', frozenAt: null },
      }),
      this.prisma.membershipExtension.create({
        data: { gymId, memberId: member.id, membershipId: membership.id, days },
      }),
    ]);
    return {
      memberId: member.id,
      days,
      currentPeriodStart: currentPeriodStart.toISOString(),
      currentPeriodEnd: currentPeriodEnd.toISOString(),
      status: 'active' as const,
    };
  }

  async changePlan(callerId: string, memberId: string, body: object, direction: 'upgrade' | 'downgrade') {
    const gymId = await this.activeGym(callerId);
    const member = await this.requireMember(gymId, memberId);
    const membership = this.requireOpenMembership(member);
    const productId = (body as { productId?: unknown }).productId;
    if (typeof productId !== 'string' || !isUUID(productId)) {
      throw new NotFoundException('Membership product was not found');
    }
    const product = await this.prisma.membershipProduct.findFirst({ where: { id: productId, gymId } });
    if (!product) {
      throw new NotFoundException('Membership product was not found');
    }
    if (direction === 'upgrade' && product.pricePaise < membership.pricePaise) {
      throw new ConflictException(NOT_UPGRADE);
    }
    if (direction === 'downgrade' && product.pricePaise > membership.pricePaise) {
      throw new ConflictException(NOT_DOWNGRADE);
    }
    return this.members.switchProduct(callerId, memberId, body);
  }

  async requestCancellation(callerId: string, memberId: string, body: object) {
    const reason = parseCancellationReason((body as { reason?: unknown }).reason);
    const gymId = await this.activeGym(callerId);
    const member = await this.requireMember(gymId, memberId);
    const membership = this.requireOpenMembership(member);
    try {
      const row = await this.prisma.membershipCancellation.create({
        data: { gymId, memberId: member.id, membershipId: membership.id, reason },
      });
      return presentCancellation(row);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(CANCELLATION_OPEN);
      }
      throw error;
    }
  }

  async decide(callerId: string, cancellationId: string, approved: boolean) {
    const gymId = await this.activeGym(callerId);
    if (!isUUID(cancellationId)) {
      throw new NotFoundException(CANCELLATION_NOT_FOUND);
    }
    const row = await this.prisma.membershipCancellation.findFirst({
      where: { id: cancellationId, gymId },
    });
    if (!row) {
      throw new NotFoundException(CANCELLATION_NOT_FOUND);
    }
    if (row.status !== 'requested') {
      throw new ConflictException(CANCELLATION_CLOSED);
    }
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      if (approved) {
        await tx.membership.update({
          where: { id: row.membershipId },
          data: { status: 'active', frozenAt: null, currentPeriodEnd: now },
        });
      }
      await tx.membershipCancellation.update({
        where: { id: row.id },
        data: { status: approved ? 'approved' : 'rejected', decidedAt: now },
      });
    });
    return { id: row.id, status: approved ? 'approved' : 'rejected', decidedAt: now.toISOString() };
  }

  async expired(callerId: string) {
    const gymId = await this.activeGym(callerId);
    const now = new Date();
    const members = await this.prisma.member.findMany({
      where: { gymId, leftAt: null, membership: { isNot: null } },
      include: { membership: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: 200,
    });
    return {
      memberships: members
        .filter((member) => member.membership && reportedStatus(member.membership, now) === 'expired')
        .slice(0, 100)
        .map((member) => ({
          memberId: member.id,
          fullName: member.fullName,
          contact: member.contact,
          productName: member.membership!.productName,
          currentPeriodEnd: member.membership!.currentPeriodEnd.toISOString(),
          accountStatus: member.accountStatus,
        })),
    };
  }

  async cancellations(callerId: string) {
    const gymId = await this.activeGym(callerId);
    const rows = await this.prisma.membershipCancellation.findMany({
      where: { gymId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { member: { select: { fullName: true } } },
    });
    return { cancellations: rows.map((row) => ({ ...presentCancellation(row), fullName: row.member.fullName })) };
  }

  async history(callerId: string, memberId: string) {
    const gymId = await this.activeGym(callerId);
    await this.requireMember(gymId, memberId);
    const [payments, extensions, cancellations] = await Promise.all([
      this.prisma.membershipPayment.findMany({
        where: { gymId, memberId },
        include: { product: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      this.prisma.membershipExtension.findMany({
        where: { gymId, memberId },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      this.prisma.membershipCancellation.findMany({
        where: { gymId, memberId },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
    ]);
    return {
      plans: payments.map((payment) => ({
        action: payment.action,
        productName: payment.product.name,
        price: paiseToRupees(payment.listPricePaise),
        paidOn: payment.paidOn.toISOString().slice(0, 10),
        createdAt: payment.createdAt.toISOString(),
      })),
      extensions: extensions.map((extension) => ({
        days: extension.days,
        createdAt: extension.createdAt.toISOString(),
      })),
      cancellations: cancellations.map(presentCancellation),
    };
  }

  private requireOpenMembership<T extends { leftAt: Date | null; membership: { id: string; status: 'active' | 'frozen'; pricePaise: number; currentPeriodStart: Date; currentPeriodEnd: Date } | null }>(
    member: T,
  ) {
    if (member.leftAt) {
      throw new ConflictException(MEMBER_LEFT);
    }
    if (!member.membership) {
      throw new ConflictException(NO_MEMBERSHIP);
    }
    return member.membership;
  }

  private async requireMember(gymId: string, memberId: string) {
    if (!isUUID(memberId)) {
      throw new NotFoundException(MEMBER_NOT_FOUND);
    }
    const member = await this.prisma.member.findFirst({
      where: { id: memberId, gymId },
      include: { membership: true },
    });
    if (!member) {
      throw new NotFoundException(MEMBER_NOT_FOUND);
    }
    return member;
  }

  private async activeGym(callerId: string): Promise<string> {
    const gym = await this.staff.gymForCaller(callerId);
    if (gym.status !== 'active') {
      throw new ConflictException(GYM_NOT_ACTIVE);
    }
    return gym.id;
  }
}

function presentCancellation(row: {
  id: string;
  reason: string;
  status: string;
  createdAt: Date;
  decidedAt: Date | null;
}) {
  return {
    id: row.id,
    reason: row.reason,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    decidedAt: row.decidedAt?.toISOString() ?? null,
  };
}
