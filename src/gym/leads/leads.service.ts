import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import { StaffService } from '../staff/staff.service.js';
import {
  FOLLOW_UP_DONE,
  FOLLOW_UP_NOT_FOUND,
  LEAD_CLOSED,
  LEAD_INVALID,
  LEAD_NOT_FOUND,
  LEAD_SOURCES,
  LEAD_STAGES,
  TRIAL_NOT_FOUND,
  WEBSITE_NOT_FOUND,
  conversionReport,
  isClosed,
  parseAssignee,
  parseFollowUp,
  parseLead,
  parseLeadUpdate,
  parseNote,
  parseTrial,
  parseTrialUpdate,
} from './lead-rules.js';

const GYM_NOT_ACTIVE = 'Lead management requires an active gym';
const MEMBER_NOT_FOUND = 'Member was not found';
const STAFF_NOT_FOUND = 'Staff member was not found';
const STAFF_DISABLED = 'Staff account is disabled';
const ENQUIRIES_CLOSED = 'Enquiries are closed';
const TRIALS_CLOSED = 'Trials are closed';

const leadInclude = {
  assignee: { select: { id: true, fullName: true } },
  followUps: { orderBy: { dueOn: 'asc' as const }, take: 20 },
  trials: { orderBy: { trialOn: 'desc' as const }, take: 20 },
};

@Injectable()
export class LeadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly staff: StaffService,
  ) {}

  async list(callerId: string, stage?: string, source?: string) {
    const gymId = await this.activeGym(callerId);
    if (stage !== undefined && !(LEAD_STAGES as readonly string[]).includes(stage)) {
      throw new BadRequestException(LEAD_INVALID);
    }
    if (source !== undefined && !(LEAD_SOURCES as readonly string[]).includes(source)) {
      throw new BadRequestException(LEAD_INVALID);
    }
    const leads = await this.prisma.lead.findMany({
      where: { gymId, ...(stage ? { stage } : {}), ...(source ? { source } : {}) },
      include: { assignee: { select: { id: true, fullName: true } }, followUps: { where: { status: 'pending' }, orderBy: { dueOn: 'asc' }, take: 1 } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return {
      leads: leads.map((lead) => ({
        ...present(lead),
        nextFollowUp: lead.followUps[0] ? lead.followUps[0].dueOn.toISOString().slice(0, 10) : null,
      })),
    };
  }

  async create(callerId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const values = parseLead(body, false);
    return this.insert(gymId, values);
  }

  async capture(body: object) {
    const values = parseLead(body, true);
    const website = await this.prisma.gymWebsite.findUnique({
      where: { subdomain: values.subdomain },
      include: { gym: { select: { status: true } } },
    });
    if (!website?.subdomainActive || website.gym.status !== 'active') {
      throw new NotFoundException(WEBSITE_NOT_FOUND);
    }
    await this.requireForm(website.gymId, 'enquiriesEnabled');
    return this.insert(website.gymId, values);
  }

  async bookTrial(body: object) {
    const values = parseLead(body, true);
    const trialOn = parseFollowUp({ dueOn: (body as { trialOn?: unknown }).trialOn, note: 'Trial' }).dueOn;
    const website = await this.prisma.gymWebsite.findUnique({
      where: { subdomain: values.subdomain },
      include: { gym: { select: { status: true } } },
    });
    if (!website?.subdomainActive || website.gym.status !== 'active') {
      throw new NotFoundException(WEBSITE_NOT_FOUND);
    }
    await this.requireForm(website.gymId, 'trialsEnabled');
    const lead = await this.insert(website.gymId, values);
    const row = await this.prisma.leadTrial.create({
      data: { gymId: website.gymId, leadId: lead.id, trialOn: new Date(`${trialOn}T00:00:00.000Z`), note: values.note },
    });
    await this.prisma.leadEvent.create({ data: { gymId: website.gymId, leadId: lead.id, kind: 'trial', label: `Trial on ${trialOn}` } });
    return { id: lead.id, trialOn: row.trialOn.toISOString().slice(0, 10), status: row.status };
  }

  async get(callerId: string, leadId: string) {
    const gymId = await this.activeGym(callerId);
    return presentDetail(await this.requireLead(gymId, leadId));
  }

  async update(callerId: string, leadId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const lead = await this.requireLead(gymId, leadId);
    return this.saveStage(gymId, lead, parseLeadUpdate(body));
  }

  async assign(callerId: string, leadId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const lead = await this.requireLead(gymId, leadId);
    this.open(lead.stage);
    const staffId = parseAssignee(body);
    const assignee = staffId === null ? null : await this.requireStaff(gymId, staffId);
    const saved = await this.prisma.$transaction(async (tx) => {
      const row = await tx.lead.update({ where: { id: lead.id }, data: { assigneeId: assignee?.id ?? null }, include: leadInclude });
      await tx.leadEvent.create({
        data: { gymId, leadId: lead.id, kind: 'assignment', label: assignee ? `Assigned to ${assignee.fullName}` : 'Assignment cleared' },
      });
      return row;
    });
    return presentDetail(saved);
  }

  async addNote(callerId: string, leadId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const lead = await this.requireLead(gymId, leadId);
    this.open(lead.stage);
    const note = parseNote(body);
    const event = await this.prisma.leadEvent.create({ data: { gymId, leadId: lead.id, kind: 'note', label: note } });
    return { id: event.id, body: event.label, createdAt: event.createdAt.toISOString() };
  }

  async addFollowUp(callerId: string, leadId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const lead = await this.requireLead(gymId, leadId);
    this.open(lead.stage);
    const values = parseFollowUp(body);
    const row = await this.prisma.$transaction(async (tx) => {
      const followUp = await tx.leadFollowUp.create({
        data: { gymId, leadId: lead.id, dueOn: utcDate(values.dueOn), note: values.note },
      });
      await tx.leadEvent.create({ data: { gymId, leadId: lead.id, kind: 'follow_up', label: `Follow up on ${values.dueOn}` } });
      return followUp;
    });
    return { id: row.id, dueOn: values.dueOn, note: row.note, status: row.status };
  }

  async completeFollowUp(callerId: string, followUpId: string) {
    const gymId = await this.activeGym(callerId);
    const row = await this.followUp(gymId, followUpId);
    if (row.status === 'done') throw new ConflictException(FOLLOW_UP_DONE);
    const saved = await this.prisma.leadFollowUp.update({ where: { id: row.id }, data: { status: 'done' } });
    return { id: saved.id, status: saved.status };
  }

  async addTrial(callerId: string, leadId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const lead = await this.requireLead(gymId, leadId);
    this.open(lead.stage);
    const values = parseTrial(body);
    const row = await this.prisma.$transaction(async (tx) => {
      const trial = await tx.leadTrial.create({
        data: { gymId, leadId: lead.id, trialOn: utcDate(values.trialOn), note: values.note },
      });
      await tx.leadEvent.create({ data: { gymId, leadId: lead.id, kind: 'trial', label: `Trial on ${values.trialOn}` } });
      return trial;
    });
    return { id: row.id, trialOn: values.trialOn, status: row.status, note: row.note };
  }

  async updateTrial(callerId: string, trialId: string, body: object) {
    const gymId = await this.activeGym(callerId);
    const row = await this.trial(gymId, trialId);
    const values = parseTrialUpdate(body);
    const saved = await this.prisma.leadTrial.update({
      where: { id: row.id },
      data: { status: values.status, ...(values.note !== undefined ? { note: values.note } : {}) },
    });
    return { id: saved.id, trialOn: saved.trialOn.toISOString().slice(0, 10), status: saved.status, note: saved.note };
  }

  async history(callerId: string, leadId: string) {
    const gymId = await this.activeGym(callerId);
    await this.requireLead(gymId, leadId);
    const events = await this.prisma.leadEvent.findMany({
      where: { leadId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return { events: events.map((event) => ({ kind: event.kind, label: event.label, createdAt: event.createdAt.toISOString() })) };
  }

  async report(callerId: string) {
    const gymId = await this.activeGym(callerId);
    const leads = await this.prisma.lead.findMany({ where: { gymId }, select: { stage: true, source: true } });
    return conversionReport(leads);
  }

  private async saveStage(gymId: string, lead: { id: string; stage: string; lostReason: string | null; memberId: string | null }, values: ReturnType<typeof parseLeadUpdate>) {
    const stage = values.stage ?? lead.stage;
    const lostReason = stage === 'lost' ? (values.lostReason === undefined ? lead.lostReason : values.lostReason) : null;
    if (stage === 'lost' && !lostReason) throw new BadRequestException(LEAD_INVALID);
    let memberId = stage === 'converted' ? (values.memberId === undefined ? lead.memberId : values.memberId) : null;
    if (memberId) await this.requireMember(gymId, memberId);
    const saved = await this.prisma.$transaction(async (tx) => {
      const row = await tx.lead.update({
        where: { id: lead.id },
        data: {
          ...(values.fullName ? { fullName: values.fullName } : {}),
          ...(values.contact ? { contact: values.contact } : {}),
          stage,
          lostReason,
          memberId,
        },
        include: leadInclude,
      });
      if (values.stage && values.stage !== lead.stage) {
        await tx.leadEvent.create({ data: { gymId, leadId: lead.id, kind: 'stage', label: `Stage ${values.stage}` } });
      }
      return row;
    });
    return presentDetail(saved);
  }

  private async insert(gymId: string, values: { fullName: string; contact: string; source: string; note: string | null }) {
    const lead = await this.prisma.$transaction(async (tx) => {
      const row = await tx.lead.create({
        data: { gymId, fullName: values.fullName, contact: values.contact, source: values.source },
        include: leadInclude,
      });
      await tx.leadEvent.create({ data: { gymId, leadId: row.id, kind: 'created', label: 'Enquiry recorded' } });
      if (values.note) await tx.leadEvent.create({ data: { gymId, leadId: row.id, kind: 'note', label: values.note } });
      return row;
    });
    return presentDetail(lead);
  }

  private open(stage: string) {
    if (isClosed(stage)) throw new ConflictException(LEAD_CLOSED);
  }

  private async requireLead(gymId: string, leadId: string) {
    if (!isUUID(leadId)) throw new NotFoundException(LEAD_NOT_FOUND);
    const lead = await this.prisma.lead.findFirst({ where: { id: leadId, gymId }, include: leadInclude });
    if (!lead) throw new NotFoundException(LEAD_NOT_FOUND);
    return lead;
  }

  private async requireStaff(gymId: string, staffId: string) {
    const staff = await this.prisma.staffMember.findFirst({ where: { id: staffId, gymId } });
    if (!staff) throw new NotFoundException(STAFF_NOT_FOUND);
    if (staff.disabledAt) throw new ConflictException(STAFF_DISABLED);
    return staff;
  }

  private async requireMember(gymId: string, memberId: string) {
    const member = await this.prisma.member.findFirst({ where: { id: memberId, gymId } });
    if (!member) throw new NotFoundException(MEMBER_NOT_FOUND);
  }

  private async followUp(gymId: string, followUpId: string) {
    if (!isUUID(followUpId)) throw new NotFoundException(FOLLOW_UP_NOT_FOUND);
    const row = await this.prisma.leadFollowUp.findFirst({ where: { id: followUpId, gymId } });
    if (!row) throw new NotFoundException(FOLLOW_UP_NOT_FOUND);
    return row;
  }

  private async trial(gymId: string, trialId: string) {
    if (!isUUID(trialId)) throw new NotFoundException(TRIAL_NOT_FOUND);
    const row = await this.prisma.leadTrial.findFirst({ where: { id: trialId, gymId } });
    if (!row) throw new NotFoundException(TRIAL_NOT_FOUND);
    return row;
  }

  private async requireForm(gymId: string, flag: 'enquiriesEnabled' | 'trialsEnabled') {
    const content = await this.prisma.gymWebsiteContent.findUnique({ where: { gymId } });
    if (content && !content[flag]) {
      throw new ConflictException(flag === 'enquiriesEnabled' ? ENQUIRIES_CLOSED : TRIALS_CLOSED);
    }
  }

  private async activeGym(callerId: string) {
    const gym = await this.staff.gymForCaller(callerId);
    if (gym.status !== 'active') throw new ConflictException(GYM_NOT_ACTIVE);
    return gym.id;
  }
}

function present(lead: { id: string; fullName: string; contact: string; source: string; stage: string; lostReason: string | null; memberId: string | null; assignee: { id: string; fullName: string } | null; createdAt: Date }) {
  return {
    id: lead.id,
    fullName: lead.fullName,
    contact: lead.contact,
    source: lead.source,
    stage: lead.stage,
    lostReason: lead.lostReason,
    memberId: lead.memberId,
    assignee: lead.assignee,
    createdAt: lead.createdAt.toISOString(),
  };
}

function presentDetail(lead: Parameters<typeof present>[0] & {
  followUps: Array<{ id: string; dueOn: Date; note: string; status: string }>;
  trials: Array<{ id: string; trialOn: Date; status: string; note: string | null }>;
}) {
  return {
    ...present(lead),
    followUps: lead.followUps.map((row) => ({ id: row.id, dueOn: row.dueOn.toISOString().slice(0, 10), note: row.note, status: row.status })),
    trials: lead.trials.map((row) => ({ id: row.id, trialOn: row.trialOn.toISOString().slice(0, 10), status: row.status, note: row.note })),
  };
}

function utcDate(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}
