import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ORGANIZATION_NOT_FOUND } from '../organizations/organization-rules.js';
import { isUniqueViolation } from '../../infrastructure/persistence/prisma/prisma-error.js';
import { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import {
  presentAnnouncement,
  presentArticle,
  presentFeedback,
  presentNotice,
  presentRelease,
  presentTicket,
  ticketInclude,
  ticketWhere,
} from './support-present.js';
import {
  ANNOUNCEMENT_NOT_FOUND,
  ARTICLE_CODE_USED,
  ARTICLE_NOT_FOUND,
  ASSIGNEE_NOT_STAFF,
  FEEDBACK_CONFLICT,
  FEEDBACK_NOT_FOUND,
  ONBOARDING_STEPS,
  RELEASE_NOT_FOUND,
  RELEASE_VERSION_USED,
  TICKET_NOT_FOUND,
  USER_NOT_FOUND,
  feedbackChangeAllowed,
  isSupportStaff,
  parseAnnouncement,
  parseArticle,
  parseArticleUpdate,
  parseAssign,
  parseFeedback,
  parseFeedbackStatus,
  parseNote,
  parseOnboarding,
  parseRelease,
  parseTicketCreate,
  parseTicketUpdate,
} from './support-rules.js';

const RECENT = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class SupportService {
  constructor(private readonly prisma: PrismaService) {}

  async tickets(query: { status?: string; priority?: string; gymId?: string }) {
    const where = ticketWhere(query);
    const rows = await this.prisma.supportTicket.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: RECENT,
      include: ticketInclude,
    });
    return { tickets: rows.map(presentTicket) };
  }

  async createTicket(actorId: string, body: object) {
    const values = parseTicketCreate(body);
    await this.requireGym(values.gymId);
    const row = await this.prisma.supportTicket.create({
      data: { ...values, status: 'open', openerUserId: actorId },
      include: ticketInclude,
    });
    await this.recordSupport(actorId, row.gymId, row.id, 'support_opened');
    return presentTicket(row);
  }

  async ticket(id: string) {
    return presentTicket(await this.requireTicket(id));
  }

  async updateTicket(id: string, body: object) {
    const values = parseTicketUpdate(body);
    await this.requireTicket(id);
    const row = await this.prisma.supportTicket.update({
      where: { id },
      data: values,
      include: ticketInclude,
    });
    return presentTicket(row);
  }

  async assignTicket(id: string, actorId: string, body: object) {
    const { assigneeUserId } = parseAssign(body);
    await this.requireTicket(id);
    const user = await this.prisma.userAccount.findUnique({
      where: { id: assigneeUserId },
      include: { role: true },
    });
    if (!user) {
      throw new NotFoundException(USER_NOT_FOUND);
    }
    if (!isSupportStaff(user.role)) {
      throw new ConflictException(ASSIGNEE_NOT_STAFF);
    }
    const row = await this.prisma.supportTicket.update({
      where: { id },
      data: { assigneeUserId, status: 'assigned' },
      include: ticketInclude,
    });
    await this.recordSupport(actorId, row.gymId, row.id, 'support_assigned');
    return presentTicket(row);
  }

  async addNote(id: string, actorId: string, body: object) {
    const values = parseNote(body);
    const ticket = await this.requireTicket(id);
    const note = await this.prisma.supportTicketNote.create({
      data: { ticketId: id, authorUserId: actorId, body: values.body },
      include: { author: { select: { email: true } } },
    });
    await this.recordSupport(actorId, ticket.gymId, id, 'support_note_added');
    return {
      id: note.id,
      body: note.body,
      createdAt: note.createdAt,
      authorEmail: note.author.email,
      internal: true,
    };
  }

  async history(gymId: string) {
    await this.requireGym(gymId);
    const rows = await this.prisma.auditLog.findMany({
      where: { gymId },
      include: { actor: { select: { email: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 20,
    });
    return {
      entries: rows.map((row) => ({
        id: row.id,
        action: row.action,
        actorEmail: row.actor.email,
        targetType: row.targetType,
        targetId: row.targetId,
        detail: row.detail,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }

  async onboarding(gymId: string) {
    await this.requireGym(gymId);
    const rows = await this.prisma.supportOnboarding.findMany({ where: { gymId } });
    return {
      steps: ONBOARDING_STEPS.map((step) => {
        const row = rows.find((item) => item.step === step);
        return { step, status: row?.status ?? 'pending', updatedAt: row?.updatedAt ?? null };
      }),
    };
  }

  async saveOnboarding(gymId: string, actorId: string, body: object) {
    const values = parseOnboarding(body);
    await this.requireGym(gymId);
    await this.prisma.supportOnboarding.upsert({
      where: { gymId_step: { gymId, step: values.step } },
      create: { gymId, actorUserId: actorId, ...values },
      update: { status: values.status, actorUserId: actorId },
    });
    return this.onboarding(gymId);
  }

  async announcements() {
    const rows = await this.prisma.platformAnnouncement.findMany({
      orderBy: { createdAt: 'desc' },
      take: RECENT,
      include: { actor: { select: { email: true } } },
    });
    return { announcements: rows.map(presentAnnouncement) };
  }

  async createAnnouncement(actorId: string, body: object) {
    const values = parseAnnouncement(body);
    const row = await this.prisma.platformAnnouncement.create({
      data: { actorUserId: actorId, status: 'draft', ...values },
      include: { actor: { select: { email: true } } },
    });
    return presentAnnouncement(row);
  }

  async publishAnnouncement(id: string) {
    if (!UUID.test(id)) {
      throw new NotFoundException(ANNOUNCEMENT_NOT_FOUND);
    }
    const row = await this.prisma.platformAnnouncement.findUnique({ where: { id } });
    if (!row) {
      throw new NotFoundException(ANNOUNCEMENT_NOT_FOUND);
    }
    const updated = await this.prisma.platformAnnouncement.update({
      where: { id },
      data: row.status === 'published' ? {} : { status: 'published', publishedAt: new Date() },
      include: { actor: { select: { email: true } } },
    });
    return presentAnnouncement(updated);
  }

  async notifications() {
    const rows = await this.prisma.platformNotice.findMany({
      orderBy: { createdAt: 'desc' },
      take: RECENT,
      include: { actor: { select: { email: true } } },
    });
    return { notifications: rows.map(presentNotice) };
  }

  async createNotification(actorId: string, body: object) {
    const values = parseAnnouncement(body);
    const row = await this.prisma.platformNotice.create({
      data: { actorUserId: actorId, ...values },
      include: { actor: { select: { email: true } } },
    });
    return presentNotice(row);
  }

  async releaseNotes() {
    const rows = await this.prisma.releaseNote.findMany({
      orderBy: { createdAt: 'desc' },
      take: RECENT,
      include: { actor: { select: { email: true } } },
    });
    return { releaseNotes: rows.map(presentRelease) };
  }

  async createRelease(actorId: string, body: object) {
    const values = parseRelease(body);
    try {
      const row = await this.prisma.releaseNote.create({
        data: { actorUserId: actorId, status: 'draft', ...values },
        include: { actor: { select: { email: true } } },
      });
      return presentRelease(row);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(RELEASE_VERSION_USED);
      }
      throw error;
    }
  }

  async publishRelease(id: string) {
    if (!UUID.test(id)) {
      throw new NotFoundException(RELEASE_NOT_FOUND);
    }
    const row = await this.prisma.releaseNote.findUnique({ where: { id } });
    if (!row) {
      throw new NotFoundException(RELEASE_NOT_FOUND);
    }
    const updated = await this.prisma.releaseNote.update({
      where: { id },
      data: row.status === 'published' ? {} : { status: 'published', publishedAt: new Date() },
      include: { actor: { select: { email: true } } },
    });
    return presentRelease(updated);
  }

  async articles() {
    const rows = await this.prisma.knowledgeArticle.findMany({
      orderBy: { code: 'asc' },
      include: { actor: { select: { email: true } } },
    });
    return { articles: rows.map(presentArticle) };
  }

  async createArticle(actorId: string, body: object) {
    const values = parseArticle(body);
    try {
      const row = await this.prisma.knowledgeArticle.create({
        data: { actorUserId: actorId, status: 'draft', ...values },
        include: { actor: { select: { email: true } } },
      });
      return presentArticle(row);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(ARTICLE_CODE_USED);
      }
      throw error;
    }
  }

  async updateArticle(code: string, body: object) {
    const values = parseArticleUpdate(body);
    const existing = await this.prisma.knowledgeArticle.findUnique({ where: { code } });
    if (!existing) {
      throw new NotFoundException(ARTICLE_NOT_FOUND);
    }
    const row = await this.prisma.knowledgeArticle.update({
      where: { code },
      data: values,
      include: { actor: { select: { email: true } } },
    });
    return presentArticle(row);
  }

  async feedback() {
    const rows = await this.prisma.customerFeedback.findMany({
      orderBy: { createdAt: 'desc' },
      take: RECENT,
      include: { actor: { select: { email: true } }, gym: { select: { gymName: true } } },
    });
    return { feedback: rows.map(presentFeedback) };
  }

  async createFeedback(actorId: string, body: object) {
    const values = parseFeedback(body);
    await this.requireGym(values.gymId);
    const row = await this.prisma.customerFeedback.create({
      data: { actorUserId: actorId, status: 'new', ...values },
      include: { actor: { select: { email: true } }, gym: { select: { gymName: true } } },
    });
    return presentFeedback(row);
  }

  async updateFeedback(id: string, body: object) {
    const values = parseFeedbackStatus(body);
    if (!UUID.test(id)) {
      throw new NotFoundException(FEEDBACK_NOT_FOUND);
    }
    const existing = await this.prisma.customerFeedback.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(FEEDBACK_NOT_FOUND);
    }
    if (!feedbackChangeAllowed(existing.status, values.status)) {
      throw new ConflictException(FEEDBACK_CONFLICT);
    }
    const row = await this.prisma.customerFeedback.update({
      where: { id },
      data: { status: values.status },
      include: { actor: { select: { email: true } }, gym: { select: { gymName: true } } },
    });
    return presentFeedback(row);
  }

  private async recordSupport(actorId: string, gymId: string, ticketId: string, action: string) {
    await this.prisma.auditLog.create({
      data: {
        gymId,
        actorUserId: actorId,
        action,
        targetType: 'support',
        targetId: ticketId,
        detail: {},
      },
    });
  }

  private async requireGym(id: string) {
    if (!UUID.test(id)) {
      throw new NotFoundException(ORGANIZATION_NOT_FOUND);
    }
    const gym = await this.prisma.gym.findUnique({ where: { id } });
    if (!gym) {
      throw new NotFoundException(ORGANIZATION_NOT_FOUND);
    }
    return gym;
  }

  private async requireTicket(id: string) {
    if (!UUID.test(id)) {
      throw new NotFoundException(TICKET_NOT_FOUND);
    }
    const row = await this.prisma.supportTicket.findUnique({ where: { id }, include: ticketInclude });
    if (!row) {
      throw new NotFoundException(TICKET_NOT_FOUND);
    }
    return row;
  }
}
