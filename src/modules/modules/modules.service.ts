import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Plan, PlatformModule } from '@prisma/client';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { ORGANIZATION_ARCHIVED, ORGANIZATION_NOT_FOUND } from '../organizations/organization-rules.js';
import { isInEffect, pickCurrent } from '../subscriptions/subscription-state.js';
import {
  MODULE_EXCEPTION_NOT_FOUND,
  MODULE_NOT_FOUND,
  PLAN_NOT_FOUND,
  PLATFORM_MODULES,
  parseException,
  parseModuleUpdate,
  parsePlanModule,
  resolveModuleGrant,
  type ModuleExceptionInput,
} from './module-rules.js';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class ModulesService {
  constructor(private readonly prisma: PrismaService) {}

  async list() {
    const [modules, plans] = await Promise.all([
      this.prisma.platformModule.findMany({
        include: { planModules: true },
        orderBy: { sortOrder: 'asc' },
      }),
      this.prisma.plan.findMany(),
    ]);
    const orderedPlans = [...plans].sort(byPriceThenCode);
    return {
      modules: modules.map((module) => ({
        code: module.code,
        name: module.name,
        isActive: module.isActive,
        rollout: module.rollout,
        plans: orderedPlans.map((plan) => {
          const grant = module.planModules.find((row) => row.planId === plan.id);
          return {
            code: plan.code,
            enabled: grant !== undefined,
            usageLimit: grant?.usageLimit ?? null,
          };
        }),
      })),
    };
  }

  async update(code: string, body: object) {
    const values = parseModuleUpdate(body);
    await this.requireModule(code);
    const saved = await this.prisma.platformModule.update({
      where: { code },
      data: values,
    });
    return moduleBody(saved);
  }

  async setPlanAccess(code: string, planCode: string, body: object) {
    const values = parsePlanModule(body);
    const [module, plan] = await Promise.all([
      this.requireModule(code),
      this.requirePlan(planCode),
    ]);
    if (!values.enabled) {
      await this.prisma.planModule.deleteMany({
        where: { moduleCode: module.code, planId: plan.id },
      });
      return { code: plan.code, enabled: false, usageLimit: null };
    }
    await this.prisma.planModule.upsert({
      where: { planId_moduleCode: { planId: plan.id, moduleCode: module.code } },
      create: {
        planId: plan.id,
        moduleCode: module.code,
        usageLimit: values.usageLimit,
      },
      update: { usageLimit: values.usageLimit },
    });
    return { code: plan.code, enabled: true, usageLimit: values.usageLimit };
  }

  async organizationAccess(gymId: string) {
    await this.requireGym(gymId);
    const now = new Date();
    const [modules, subscriptions] = await Promise.all([
      this.prisma.platformModule.findMany({
        include: {
          planModules: true,
          exceptions: { where: { gymId } },
        },
        orderBy: { sortOrder: 'asc' },
      }),
      this.prisma.subscription.findMany({
        where: { gymId },
        include: { plan: { select: { id: true, code: true, name: true } } },
      }),
    ]);
    const current = pickCurrent(subscriptions.filter((row) => isInEffect(row, now)));
    return {
      plan: current ? { code: current.plan.code, name: current.plan.name } : null,
      modules: modules.map((module) => {
        const planGrant = current
          ? module.planModules.find((row) => row.planId === current.plan.id)
          : undefined;
        const exception = module.exceptions[0] ?? null;
        const resolved = resolveModuleGrant({
          isActive: module.isActive,
          rollout: module.rollout,
          planEnabled: planGrant !== undefined,
          planUsageLimit: planGrant?.usageLimit ?? null,
          exception: exception ? toException(exception) : null,
          subscriptionInEffect: current !== null,
        });
        return {
          code: module.code,
          name: module.name,
          isActive: module.isActive,
          rollout: module.rollout,
          granted: resolved.granted,
          usageLimit: resolved.usageLimit,
          source: resolved.source,
          exception: exception
            ? {
                effect: exception.effect,
                limitOverride: exception.limitOverride,
                usageLimit: exception.usageLimit,
              }
            : null,
        };
      }),
    };
  }

  async setException(gymId: string, code: string, body: object) {
    const values = parseException(body);
    const gym = await this.requireWritableGym(gymId);
    const module = await this.requireModule(code);
    const saved = await this.prisma.organizationModuleException.upsert({
      where: { gymId_moduleCode: { gymId: gym.id, moduleCode: module.code } },
      create: {
        gymId: gym.id,
        moduleCode: module.code,
        effect: values.effect,
        limitOverride: values.limitOverride,
        usageLimit: values.usageLimit,
      },
      update: {
        effect: values.effect,
        limitOverride: values.limitOverride,
        usageLimit: values.usageLimit,
      },
    });
    return {
      effect: saved.effect,
      limitOverride: saved.limitOverride,
      usageLimit: saved.usageLimit,
    };
  }

  async removeException(gymId: string, code: string) {
    const gym = await this.requireWritableGym(gymId);
    await this.requireModule(code);
    const removed = await this.prisma.organizationModuleException.deleteMany({
      where: { gymId: gym.id, moduleCode: code },
    });
    if (removed.count === 0) {
      throw new NotFoundException(MODULE_EXCEPTION_NOT_FOUND);
    }
    return { deleted: true };
  }

  async seedDefaultModules(): Promise<void> {
    await this.prisma.platformModule.createMany({
      data: PLATFORM_MODULES.map((module) => ({
        code: module.code,
        name: module.name,
        sortOrder: module.sortOrder,
        isActive: false,
        rollout: 'general',
      })),
      skipDuplicates: true,
    });
  }

  private async requireModule(code: string): Promise<PlatformModule> {
    const module = await this.prisma.platformModule.findUnique({ where: { code } });
    if (!module) {
      throw new NotFoundException(MODULE_NOT_FOUND);
    }
    return module;
  }

  private async requirePlan(code: string): Promise<Plan> {
    const plan = await this.prisma.plan.findUnique({ where: { code } });
    if (!plan) {
      throw new NotFoundException(PLAN_NOT_FOUND);
    }
    return plan;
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

  private async requireWritableGym(id: string) {
    const gym = await this.requireGym(id);
    if (gym.status === 'archived') {
      throw new ConflictException(ORGANIZATION_ARCHIVED);
    }
    return gym;
  }
}

function moduleBody(module: PlatformModule) {
  return {
    code: module.code,
    name: module.name,
    isActive: module.isActive,
    rollout: module.rollout,
  };
}

function toException(row: {
  effect: ModuleExceptionInput['effect'];
  limitOverride: boolean;
  usageLimit: number | null;
}): ModuleExceptionInput {
  return {
    effect: row.effect,
    limitOverride: row.limitOverride,
    usageLimit: row.usageLimit,
  };
}

function byPriceThenCode(left: Plan, right: Plan): number {
  if (left.priceMonthlyPaise !== right.priceMonthlyPaise) {
    return left.priceMonthlyPaise - right.priceMonthlyPaise;
  }
  return left.code < right.code ? -1 : left.code > right.code ? 1 : 0;
}
