import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { StaffService } from '../staff/staff.service.js';
import {
  parseAnnouncement,
  parseAppMessage,
  parseAttendance,
  parseBranding,
  parseContent,
  parseDiet,
  parseMembership,
  parseModules,
  parseNotification,
  parseWorkout,
} from './member-app-rules.js';

const GYM_NOT_ACTIVE = 'Member app management requires an active gym';
const MEMBER_NOT_FOUND = 'Member was not found';
const MEMBER_LEFT = 'Member has left';
const ANNOUNCEMENT_NOT_FOUND = 'Announcement was not found';

@Injectable()
export class MemberAppService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly staff: StaffService,
  ) {}

  async settings(callerId: string) {
    const gymId = await this.activeGym(callerId);
    return this.present(gymId);
  }

  async saveBranding(callerId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    await this.prisma.memberApp.upsert({ where: { gymId }, create: { gymId, ...parseBranding(body) }, update: parseBranding(body) });
    return this.present(gymId);
  }

  async saveModules(callerId: string, body: object) {
    return this.save(callerId, parseModules(body));
  }

  async saveWorkout(callerId: string, body: object) {
    return this.save(callerId, parseWorkout(body));
  }

  async saveDiet(callerId: string, body: object) {
    return this.save(callerId, parseDiet(body));
  }

  async saveMembership(callerId: string, body: object) {
    return this.save(callerId, parseMembership(body));
  }

  async saveAttendance(callerId: string, body: object) {
    return this.save(callerId, parseAttendance(body));
  }

  async saveContent(callerId: string, body: object) {
    return this.save(callerId, parseContent(body));
  }

  async accounts(callerId: string) {
    const gymId = await this.activeGym(callerId);
    const members = await this.prisma.member.findMany({
      where: { gymId, leftAt: null },
      include: { appAccess: true },
      orderBy: { fullName: 'asc' },
      take: 100,
    });
    return {
      accounts: members.map((member) => ({
        memberId: member.id,
        fullName: member.fullName,
        accountStatus: member.accountStatus,
        appEnabled: member.appAccess?.appEnabled ?? true,
      })),
    };
  }

  async setAccess(callerId: string, memberId: string, appEnabled: boolean) {
    const gymId = await this.activeGym(callerId);
    await this.requireMember(gymId, memberId);
    await this.prisma.memberAppAccess.upsert({
      where: { memberId },
      create: { memberId, gymId, appEnabled },
      update: { appEnabled },
    });
    return { memberId, appEnabled };
  }

  async announcements(callerId: string) {
    const gymId = await this.activeGym(callerId);
    const rows = await this.prisma.appAnnouncement.findMany({ where: { gymId }, orderBy: { createdAt: 'desc' }, take: 50 });
    return { announcements: rows.map(presentAnnouncement) };
  }

  async addAnnouncement(callerId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const values = parseAnnouncement(body, false);
    const row = await this.prisma.appAnnouncement.create({ data: { gymId, title: values.title!, body: values.body!, published: values.published ?? false } });
    return presentAnnouncement(row);
  }

  async updateAnnouncement(callerId: string, announcementId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    if (!isUUID(announcementId)) throw new NotFoundException(ANNOUNCEMENT_NOT_FOUND);
    const values = parseAnnouncement(body, true);
    const updated = await this.prisma.appAnnouncement.updateMany({ where: { id: announcementId, gymId }, data: values });
    if (updated.count === 0) throw new NotFoundException(ANNOUNCEMENT_NOT_FOUND);
    return presentAnnouncement(await this.prisma.appAnnouncement.findUniqueOrThrow({ where: { id: announcementId } }));
  }

  async notifications(callerId: string) {
    const gymId = await this.activeGym(callerId);
    const rows = await this.prisma.appNotification.findMany({ where: { gymId }, orderBy: { createdAt: 'desc' }, take: 20 });
    return { notifications: rows.map((row) => ({ ...presentNote(row), delivery: 'recorded' as const, sent: false })) };
  }

  async addNotification(callerId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const values = parseNotification(body);
    const row = await this.prisma.appNotification.create({ data: { gymId, ...values } });
    return { ...presentNote(row), delivery: 'recorded' as const, sent: false };
  }

  async messages(callerId: string, memberId?: string) {
    const gymId = await this.activeGym(callerId);
    if (memberId !== undefined && !isUUID(memberId)) throw new NotFoundException(MEMBER_NOT_FOUND);
    const rows = await this.prisma.appMessage.findMany({
      where: { gymId, ...(memberId ? { memberId } : {}) },
      include: { member: { select: { fullName: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return { messages: rows.map(presentMessage) };
  }

  async addMessage(callerId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const memberId = (body as { memberId?: unknown }).memberId;
    if (typeof memberId !== 'string') throw new NotFoundException(MEMBER_NOT_FOUND);
    const member = await this.requireMember(gymId, memberId);
    const row = await this.prisma.appMessage.create({
      data: { gymId, memberId: member.id, body: parseAppMessage(body) },
      include: { member: { select: { fullName: true } } },
    });
    return presentMessage(row);
  }

  private async save(callerId: string, data: object) {
    const gymId = await this.activeGym(callerId);
    await this.prisma.memberApp.upsert({ where: { gymId }, create: { gymId, ...data }, update: data });
    return this.present(gymId);
  }

  private async present(gymId: string) {
    const gym = await this.prisma.gym.findUniqueOrThrow({ where: { id: gymId }, include: { configuration: true, memberApp: true } });
    const app = gym.memberApp;
    return {
      appName: app?.appName ?? gym.gymName ?? 'Member app',
      logoValue: gym.logoValue,
      primaryColor: app?.primaryColor ?? gym.configuration?.primaryColor ?? '#111827',
      accentColor: app?.accentColor ?? gym.configuration?.accentColor ?? '#2563eb',
      modules: {
        workouts: app?.workouts ?? true,
        diet: app?.diet ?? true,
        membership: app?.membership ?? true,
        attendance: app?.attendance ?? true,
        announcements: app?.announcements ?? true,
        communication: app?.communication ?? true,
      },
      workout: { showInstructions: app?.showInstructions ?? true, showMedia: app?.showMedia ?? true },
      diet: { showPortions: app?.showPortions ?? true },
      membership: { showPrice: app?.showPrice ?? false, showBenefits: app?.showBenefits ?? true, showExpiry: app?.showExpiry ?? true },
      attendance: { qrEnabled: app?.qrEnabled ?? true },
      content: { welcomeTitle: app?.welcomeTitle ?? null, welcomeBody: app?.welcomeBody ?? null, supportNote: app?.supportNote ?? null },
    };
  }

  private async requireMember(gymId: string, memberId: string) {
    if (!isUUID(memberId)) throw new NotFoundException(MEMBER_NOT_FOUND);
    const member = await this.prisma.member.findFirst({ where: { id: memberId, gymId } });
    if (!member) throw new NotFoundException(MEMBER_NOT_FOUND);
    if (member.leftAt) throw new ConflictException(MEMBER_LEFT);
    return member;
  }

  private async activeGym(callerId: string) {
    const gym = await this.staff.gymForCaller(callerId);
    if (gym.status !== 'active') throw new ConflictException(GYM_NOT_ACTIVE);
    return gym.id;
  }
}

function presentAnnouncement(row: { id: string; title: string; body: string; published: boolean; createdAt: Date }) {
  return { id: row.id, title: row.title, body: row.body, published: row.published, createdAt: row.createdAt.toISOString() };
}

function presentNote(row: { id: string; title: string; body: string; createdAt: Date }) {
  return { id: row.id, title: row.title, body: row.body, createdAt: row.createdAt.toISOString() };
}

function presentMessage(row: { id: string; memberId: string; body: string; createdAt: Date; member: { fullName: string } }) {
  return { id: row.id, memberId: row.memberId, fullName: row.member.fullName, body: row.body, createdAt: row.createdAt.toISOString(), delivery: 'recorded' as const, sent: false };
}
