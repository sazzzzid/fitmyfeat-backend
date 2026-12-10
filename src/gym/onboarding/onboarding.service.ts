import { Injectable, NotFoundException } from '@nestjs/common';
import { ROLE_NAMES } from '../../platform/access-control/public.js';
import { ORGANIZATION_NOT_FOUND } from '../../platform/organizations/public.js';
import { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import {
  assignedPlan,
  onboardingProgress,
  parseComplete,
  type OnboardingFacts,
} from './onboarding-rules.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LIMIT = 100;

@Injectable()
export class OnboardingService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: { complete?: string }) {
    const complete = parseComplete(query.complete);
    const now = new Date();
    const [gyms, owners] = await Promise.all([
      this.prisma.gym.findMany({
        where: { status: { not: 'archived' } },
        include: gymInclude,
        orderBy: { id: 'asc' },
        take: LIMIT,
      }),
      this.prisma.userAccount.findMany({
        where: { role: { name: ROLE_NAMES.gymOwner }, gym: { is: null } },
        select: { id: true, email: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: LIMIT,
      }),
    ]);
    const logins = await this.successes(gyms.map((gym) => gym.ownerId));
    const rows = gyms.map((gym) => this.presentGym(gym, logins.has(gym.ownerId), now));
    const visible = complete === undefined ? rows : rows.filter((row) => row.complete === complete);
    const unassigned = owners.map((owner) => ({
      userId: owner.id,
      email: owner.email,
      registeredAt: owner.createdAt,
      ...onboardingProgress(ownerFacts()),
    }));
    return {
      stages: onboardingProgress(ownerFacts()).steps.map((step) => step.code),
      summary: {
        total: rows.length + owners.length,
        incomplete: rows.filter((row) => !row.complete).length + owners.length,
        active: rows.filter((row) => row.complete).length,
      },
      gyms: visible,
      unassignedOwners: complete === true ? [] : unassigned,
    };
  }

  async get(id: string) {
    if (!UUID.test(id)) {
      throw new NotFoundException(ORGANIZATION_NOT_FOUND);
    }
    const gym = await this.prisma.gym.findUnique({ where: { id }, include: gymInclude });
    if (!gym) {
      throw new NotFoundException(ORGANIZATION_NOT_FOUND);
    }
    const logins = await this.successes([gym.ownerId]);
    return this.presentGym(gym, logins.has(gym.ownerId), new Date());
  }

  private async successes(userIds: string[]): Promise<Set<string>> {
    if (userIds.length === 0) {
      return new Set();
    }
    const rows = await this.prisma.userLogin.findMany({
      where: { userId: { in: userIds }, result: 'success' },
      select: { userId: true },
      distinct: ['userId'],
    });
    return new Set(rows.map((row) => row.userId));
  }

  private presentGym(
    gym: {
      id: string;
      gymName: string | null;
      status: string;
      ownerId: string;
      owner: { email: string };
      subscriptions: Array<{
        status: string;
        currentPeriodEnd: Date | null;
        createdAt: Date;
        plan: { code: string; planModules: unknown[] };
      }>;
      moduleExceptions: unknown[];
      website: { subdomain: string | null } | null;
    },
    loggedIn: boolean,
    now: Date,
  ) {
    const plan = assignedPlan(gym.subscriptions, now);
    const facts: OnboardingFacts = {
      registered: true,
      hasGym: true,
      hasOwner: true,
      planCode: plan?.code ?? null,
      featuresConfigured: (plan?.moduleCount ?? 0) > 0 || gym.moduleExceptions.length > 0,
      subdomain: gym.website?.subdomain ?? null,
      loggedIn,
      setupComplete: gym.status !== 'setup_in_progress',
      active: gym.status === 'active',
    };
    const progress = onboardingProgress(facts);
    return {
      gymId: gym.id,
      gymName: gym.gymName,
      status: gym.status,
      ownerEmail: gym.owner.email,
      planCode: facts.planCode,
      subdomain: facts.subdomain,
      stage: progress.stage,
      complete: progress.complete,
      steps: progress.steps,
    };
  }
}

const gymInclude = {
  owner: { select: { email: true } },
  subscriptions: { include: { plan: { include: { planModules: true } } }, orderBy: { createdAt: 'desc' as const } },
  moduleExceptions: true,
  website: true,
};

function ownerFacts(): OnboardingFacts {
  return {
    registered: true,
    hasGym: false,
    hasOwner: true,
    planCode: null,
    featuresConfigured: false,
    subdomain: null,
    loggedIn: false,
    setupComplete: false,
    active: false,
  };
}
