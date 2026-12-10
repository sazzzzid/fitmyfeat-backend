import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { isUUID } from 'class-validator';
import { isUniqueViolation } from '../../infrastructure/persistence/prisma/prisma-error.js';
import { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import { StaffService } from '../staff/staff.service.js';
import {
  isChannel,
  MARKETING_INVALID,
  parseBirthday,
  parseCampaign,
  parseChallenge,
  parseChannels,
  parseCoupon,
  parseOffer,
  parsePerson,
  parsePoints,
  parseProgress,
  parseReferralProgram,
  parseReminder,
  parseReward,
} from './marketing-rules.js';

const GYM_NOT_ACTIVE = 'Marketing requires an active gym';
const MEMBER_NOT_FOUND = 'Member was not found';
const MEMBER_LEFT = 'Member has left';
const OFFER_NOT_FOUND = 'Offer was not found';
const COUPON_NOT_FOUND = 'Coupon was not found';
const COUPON_INACTIVE = 'Coupon is not active';
const COUPON_USED = 'Coupon is used up';
const COUPON_CODE_USED = 'Coupon code is already used';
const REFERRAL_NOT_FOUND = 'Referral was not found';
const REFERRAL_CONVERTED = 'Referral is already converted';
const REFERRAL_DISABLED = 'Referral program is disabled';
const REMINDERS_DISABLED = 'Reminders are disabled';
const CHANNEL_DISABLED = 'Channel is disabled';
const CHALLENGE_NOT_FOUND = 'Challenge was not found';
const CHALLENGE_JOINED = 'Challenge is already joined';
const ENTRY_NOT_FOUND = 'Challenge entry was not found';
const REWARD_NOT_FOUND = 'Reward was not found';
const REWARD_INACTIVE = 'Reward is not active';
const NOT_ENOUGH_POINTS = 'Not enough points';

@Injectable()
export class MarketingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly staff: StaffService,
  ) {}

  async settings(callerId: string) {
    return this.present(await this.activeGym(callerId));
  }

  async saveChannels(callerId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const values = parseChannels(body);
    const data = {
      ...(values.whatsapp !== undefined ? { whatsappEnabled: values.whatsapp } : {}),
      ...(values.sms !== undefined ? { smsEnabled: values.sms } : {}),
      ...(values.email !== undefined ? { emailEnabled: values.email } : {}),
    };
    await this.prisma.marketingSettings.upsert({ where: { gymId }, create: { gymId, ...data }, update: data });
    return this.present(gymId);
  }

  async saveReferralProgram(callerId: string, body: object) {
    return this.saveSettings(callerId, parseReferralProgram(body));
  }

  async saveRenewals(callerId: string, body: object) {
    return this.saveSettings(callerId, parseReminder(body, 'renewal'));
  }

  async saveBirthdays(callerId: string, body: object) {
    return this.saveSettings(callerId, parseReminder(body, 'birthday'));
  }

  async offers(callerId: string) {
    const gymId = await this.activeGym(callerId);
    const rows = await this.prisma.promotion.findMany({ where: { gymId }, orderBy: { name: 'asc' } });
    return { offers: rows.map(presentOffer) };
  }

  async addOffer(callerId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const values = parseOffer(body, false);
    return presentOffer(await this.prisma.promotion.create({
      data: { gymId, name: values.name!, description: values.description ?? null, percentOff: values.percentOff!, startsOn: values.startsOn ?? null, endsOn: values.endsOn ?? null, active: values.active ?? true },
    }));
  }

  async updateOffer(callerId: string, offerId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    await this.one(this.prisma.promotion, gymId, offerId, OFFER_NOT_FOUND);
    return presentOffer(await this.prisma.promotion.update({ where: { id: offerId }, data: parseOffer(body, true) }));
  }

  async coupons(callerId: string) {
    const gymId = await this.activeGym(callerId);
    const rows = await this.prisma.coupon.findMany({ where: { gymId }, include: { _count: { select: { redemptions: true } } }, orderBy: { code: 'asc' } });
    return { coupons: rows.map((row) => ({ ...presentCoupon(row), used: row._count.redemptions })) };
  }

  async addCoupon(callerId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    try {
      const row = await this.prisma.coupon.create({ data: { gymId, ...parseCoupon(body) } });
      return { ...presentCoupon(row), used: 0 };
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(COUPON_CODE_USED);
      throw error;
    }
  }

  async redeem(callerId: string, couponId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const coupon = await this.coupon(gymId, couponId);
    const member = await this.member(gymId, memberId(body));
    if (!coupon.active) throw new ConflictException(COUPON_INACTIVE);
    const used = await this.prisma.couponRedemption.count({ where: { couponId: coupon.id } });
    if (coupon.maxUses !== null && used >= coupon.maxUses) throw new ConflictException(COUPON_USED);
    await this.prisma.couponRedemption.create({ data: { gymId, couponId: coupon.id, memberId: member.id } });
    return { couponId: coupon.id, memberId: member.id, used: used + 1 };
  }

  async addReferral(callerId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const settings = await this.row(gymId);
    if (!settings.referralEnabled) throw new ConflictException(REFERRAL_DISABLED);
    const referrer = await this.member(gymId, memberId(body));
    const person = parsePerson(body);
    const row = await this.prisma.referral.create({ data: { gymId, referrerId: referrer.id, ...person } });
    return { id: row.id, referrerId: referrer.id, status: row.status };
  }

  async convertReferral(callerId: string, referralId: string) {
    const gymId = await this.activeGym(callerId);
    const settings = await this.row(gymId);
    const referral = await this.referral(gymId, referralId);
    if (referral.status === 'converted') throw new ConflictException(REFERRAL_CONVERTED);
    await this.prisma.$transaction(async (tx) => {
      await tx.referral.update({ where: { id: referral.id }, data: { status: 'converted' } });
      if (settings.referralPoints > 0) await this.addPoints(tx, gymId, referral.referrerId, settings.referralPoints);
    });
    return { id: referral.id, status: 'converted', points: settings.referralPoints };
  }

  async leadCampaign(callerId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const values = parseCampaign(body);
    if (values.audience !== 'all_open' && values.audience !== 'new' && values.audience !== 'contacted' && values.audience !== 'trial') {
      throw new BadRequestException(MARKETING_INVALID);
    }
    await this.requireChannel(gymId, values.channel);
    const recipientCount = await this.prisma.lead.count({
      where: { gymId, ...(values.audience === 'all_open' ? { stage: { notIn: ['converted', 'lost'] } } : { stage: values.audience }) },
    });
    return this.record(gymId, 'lead', values.name, values.channel, values.body, recipientCount);
  }

  async memberCampaign(callerId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const values = parseCampaign(body);
    if (values.audience !== 'active' && values.audience !== 'all') throw new BadRequestException(MARKETING_INVALID);
    await this.requireChannel(gymId, values.channel);
    const recipientCount = await this.prisma.member.count({
      where: { gymId, leftAt: null, ...(values.audience === 'active' ? { accountStatus: 'active' } : {}) },
    });
    return this.record(gymId, 'member', values.name, values.channel, values.body, recipientCount);
  }

  async runRenewals(callerId: string) {
    const gymId = await this.activeGym(callerId);
    const settings = await this.row(gymId);
    if (!settings.renewalEnabled || !settings.renewalBody) throw new ConflictException(REMINDERS_DISABLED);
    await this.requireChannel(gymId, settings.renewalChannel);
    const now = new Date();
    const until = new Date(now.getTime() + settings.renewalDays * 86_400_000);
    const recipientCount = await this.prisma.membership.count({
      where: { gymId, status: 'active', currentPeriodEnd: { gt: now, lte: until }, member: { leftAt: null } },
    });
    return this.record(gymId, 'renewal', 'Renewal reminder', settings.renewalChannel, settings.renewalBody, recipientCount);
  }

  async saveBirthday(callerId: string, memberId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const member = await this.member(gymId, memberId);
    const values = parseBirthday(body);
    await this.prisma.memberBirthday.upsert({ where: { memberId: member.id }, create: { memberId: member.id, gymId, ...values }, update: values });
    return { memberId: member.id, ...values };
  }

  async runBirthdays(callerId: string) {
    const gymId = await this.activeGym(callerId);
    const settings = await this.row(gymId);
    if (!settings.birthdayEnabled || !settings.birthdayBody) throw new ConflictException(REMINDERS_DISABLED);
    await this.requireChannel(gymId, settings.birthdayChannel);
    const now = new Date();
    const recipientCount = await this.prisma.memberBirthday.count({
      where: { gymId, month: now.getUTCMonth() + 1, day: now.getUTCDate(), member: { leftAt: null } },
    });
    return this.record(gymId, 'birthday', 'Birthday message', settings.birthdayChannel, settings.birthdayBody, recipientCount);
  }

  async campaigns(callerId: string) {
    const gymId = await this.activeGym(callerId);
    const rows = await this.prisma.campaign.findMany({ where: { gymId }, orderBy: { createdAt: 'desc' }, take: 20 });
    return { campaigns: rows.map(presentCampaign) };
  }

  async loyalty(callerId: string) {
    const gymId = await this.activeGym(callerId);
    const members = await this.prisma.member.findMany({ where: { gymId, leftAt: null }, include: { loyalty: true }, orderBy: { fullName: 'asc' }, take: 100 });
    return { accounts: members.map((member) => ({ memberId: member.id, fullName: member.fullName, points: member.loyalty?.points ?? 0 })) };
  }

  async adjustPoints(callerId: string, memberId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const member = await this.member(gymId, memberId);
    const points = await this.prisma.$transaction((tx) => this.addPoints(tx, gymId, member.id, parsePoints(body)));
    return { memberId: member.id, points };
  }

  async addChallenge(callerId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const row = await this.prisma.challenge.create({ data: { gymId, ...parseChallenge(body) } });
    return presentChallenge(row);
  }

  async joinChallenge(callerId: string, challengeId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    await this.one(this.prisma.challenge, gymId, challengeId, CHALLENGE_NOT_FOUND);
    const member = await this.member(gymId, memberId(body));
    try {
      const row = await this.prisma.challengeEntry.create({ data: { gymId, challengeId, memberId: member.id } });
      return { id: row.id, challengeId, memberId: member.id, progress: row.progress };
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(CHALLENGE_JOINED);
      throw error;
    }
  }

  async saveProgress(callerId: string, entryId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const progress = parseProgress(body);
    if (!isUUID(entryId)) throw new NotFoundException(ENTRY_NOT_FOUND);
    const updated = await this.prisma.challengeEntry.updateMany({ where: { id: entryId, gymId }, data: { progress } });
    if (updated.count === 0) throw new NotFoundException(ENTRY_NOT_FOUND);
    return { id: entryId, progress };
  }

  async addReward(callerId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    return presentReward(await this.prisma.reward.create({ data: { gymId, ...parseReward(body) } }));
  }

  async grantReward(callerId: string, rewardId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const reward = await this.reward(gymId, rewardId);
    if (!reward.active) throw new ConflictException(REWARD_INACTIVE);
    const member = await this.member(gymId, memberId(body));
    const points = await this.prisma.$transaction(async (tx) => {
      const balance = await this.addPoints(tx, gymId, member.id, -reward.pointsCost);
      await tx.rewardGrant.create({ data: { gymId, rewardId: reward.id, memberId: member.id } });
      return balance;
    });
    return { rewardId: reward.id, memberId: member.id, points };
  }

  private async record(gymId: string, kind: string, name: string, channel: string, body: string, recipientCount: number) {
    const row = await this.prisma.campaign.create({ data: { gymId, kind, name, channel, body, recipientCount } });
    return presentCampaign(row);
  }

  private async addPoints(tx: Prisma.TransactionClient, gymId: string, memberId: string, delta: number) {
    const current = await tx.loyaltyAccount.findUnique({ where: { memberId } });
    const points = (current?.points ?? 0) + delta;
    if (points < 0) throw new ConflictException(NOT_ENOUGH_POINTS);
    await tx.loyaltyAccount.upsert({ where: { memberId }, create: { memberId, gymId, points }, update: { points } });
    return points;
  }

  private async requireChannel(gymId: string, channel: string) {
    if (!isChannel(channel)) throw new BadRequestException(MARKETING_INVALID);
    const settings = await this.row(gymId);
    const enabled = channel === 'whatsapp' ? settings.whatsappEnabled : channel === 'sms' ? settings.smsEnabled : settings.emailEnabled;
    if (!enabled) throw new ConflictException(CHANNEL_DISABLED);
  }

  private async saveSettings(callerId: string, data: object) {
    const gymId = await this.activeGym(callerId);
    await this.prisma.marketingSettings.upsert({ where: { gymId }, create: { gymId, ...data }, update: data });
    return this.present(gymId);
  }

  private async present(gymId: string) {
    const row = await this.row(gymId);
    return {
      channels: { whatsapp: row.whatsappEnabled, sms: row.smsEnabled, email: row.emailEnabled },
      referral: { enabled: row.referralEnabled, rewardPoints: row.referralPoints },
      renewals: { enabled: row.renewalEnabled, daysBefore: row.renewalDays, channel: row.renewalChannel, body: row.renewalBody },
      birthdays: { enabled: row.birthdayEnabled, channel: row.birthdayChannel, body: row.birthdayBody },
    };
  }

  private async row(gymId: string) {
    return this.prisma.marketingSettings.upsert({ where: { gymId }, create: { gymId }, update: {} });
  }

  private async member(gymId: string, memberId: string) {
    if (!isUUID(memberId)) throw new NotFoundException(MEMBER_NOT_FOUND);
    const member = await this.prisma.member.findFirst({ where: { id: memberId, gymId } });
    if (!member) throw new NotFoundException(MEMBER_NOT_FOUND);
    if (member.leftAt) throw new ConflictException(MEMBER_LEFT);
    return member;
  }

  private async coupon(gymId: string, couponId: string) {
    return this.one(this.prisma.coupon, gymId, couponId, COUPON_NOT_FOUND);
  }

  private async referral(gymId: string, referralId: string) {
    return this.one(this.prisma.referral, gymId, referralId, REFERRAL_NOT_FOUND);
  }

  private async reward(gymId: string, rewardId: string) {
    return this.one(this.prisma.reward, gymId, rewardId, REWARD_NOT_FOUND);
  }

  private async one<T extends { findFirst: Function }>(model: T, gymId: string, id: string, message: string) {
    if (!isUUID(id)) throw new NotFoundException(message);
    const row = await model.findFirst({ where: { id, gymId } });
    if (!row) throw new NotFoundException(message);
    return row;
  }

  private async activeGym(callerId: string) {
    const gym = await this.staff.gymForCaller(callerId);
    if (gym.status !== 'active') throw new ConflictException(GYM_NOT_ACTIVE);
    return gym.id;
  }
}

function presentOffer(row: { id: string; name: string; description: string | null; percentOff: number; startsOn: Date | null; endsOn: Date | null; active: boolean }) {
  return { id: row.id, name: row.name, description: row.description, percentOff: row.percentOff, startsOn: row.startsOn?.toISOString().slice(0, 10) ?? null, endsOn: row.endsOn?.toISOString().slice(0, 10) ?? null, active: row.active };
}

function presentCoupon(row: { id: string; code: string; percentOff: number; maxUses: number | null; active: boolean }) {
  return { id: row.id, code: row.code, percentOff: row.percentOff, maxUses: row.maxUses, active: row.active };
}

function presentCampaign(row: { id: string; kind: string; name: string; channel: string; recipientCount: number; createdAt: Date }) {
  return { id: row.id, kind: row.kind, name: row.name, channel: row.channel, recipientCount: row.recipientCount, delivery: 'recorded' as const, sent: false, createdAt: row.createdAt.toISOString() };
}

function presentChallenge(row: { id: string; name: string; goal: string; startsOn: Date; endsOn: Date; active: boolean }) {
  return { id: row.id, name: row.name, goal: row.goal, startsOn: row.startsOn.toISOString().slice(0, 10), endsOn: row.endsOn.toISOString().slice(0, 10), active: row.active };
}

function presentReward(row: { id: string; name: string; pointsCost: number; active: boolean }) {
  return { id: row.id, name: row.name, pointsCost: row.pointsCost, active: row.active };
}

function memberId(body: object): string {
  const value = (body as { memberId?: unknown; referrerId?: unknown }).memberId ?? (body as { referrerId?: unknown }).referrerId;
  return typeof value === 'string' ? value : '';
}
