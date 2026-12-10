import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUniqueViolation } from '../../infrastructure/persistence/prisma/prisma-error.js';
import { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import { entitlementsFrom } from '../../platform/subscriptions/subscription-lifecycle/public.js';
import {
  BRANCH_HAS_MEMBERS,
  BRANCH_LIMIT,
  BRANCH_NOT_FOUND,
  CONFIG_ARCHIVED,
  HOLIDAY_NOT_FOUND,
  HOLIDAY_USED,
  branchAllowed,
  parseBranch,
  parseConfiguration,
  parseHoliday,
} from './gym-configuration-rules.js';
import { LOGO_REQUIRED, logoExtension, writeGymLogo, type LogoFile } from '../profile/gym-logo.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class GymConfigurationService {
  constructor(private readonly prisma: PrismaService) {}

  async get(ownerId: string) {
    const gym = await this.ownedGym(ownerId);
    return this.present(gym.id);
  }

  async update(ownerId: string, body: object) {
    const gym = await this.editableGym(ownerId);
    const values = parseConfiguration(body);
    await this.prisma.gymConfiguration.upsert({
      where: { gymId: gym.id },
      create: { gymId: gym.id, ...values },
      update: values,
    });
    return this.present(gym.id);
  }

  async saveLogo(ownerId: string, file: LogoFile | undefined) {
    const gym = await this.editableGym(ownerId);
    if (!file) {
      throw new BadRequestException(LOGO_REQUIRED);
    }
    const extension = logoExtension(file);
    if (!extension) {
      throw new BadRequestException(LOGO_REQUIRED);
    }
    const logoValue = await writeGymLogo(gym.id, extension, file.buffer);
    await this.prisma.gym.update({ where: { id: gym.id }, data: { logoValue } });
    return this.present(gym.id);
  }

  async addHoliday(ownerId: string, body: object) {
    const gym = await this.editableGym(ownerId);
    const values = parseHoliday(body);
    try {
      await this.prisma.gymHoliday.create({ data: { gymId: gym.id, ...values } });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(HOLIDAY_USED);
      }
      throw error;
    }
    return this.present(gym.id);
  }

  async deleteHoliday(ownerId: string, holidayId: string) {
    const gym = await this.editableGym(ownerId);
    if (!UUID.test(holidayId)) {
      throw new NotFoundException(HOLIDAY_NOT_FOUND);
    }
    const removed = await this.prisma.gymHoliday.deleteMany({ where: { id: holidayId, gymId: gym.id } });
    if (removed.count !== 1) {
      throw new NotFoundException(HOLIDAY_NOT_FOUND);
    }
    return { deleted: true };
  }

  async addBranch(ownerId: string, body: object) {
    const gym = await this.editableGym(ownerId);
    const values = parseBranch(body);
    const existing = await this.prisma.gymBranch.count({ where: { gymId: gym.id } });
    if (!branchAllowed(existing, await this.maxBranches(gym.id))) {
      throw new ConflictException(BRANCH_LIMIT);
    }
    await this.prisma.$transaction(async (tx) => {
      if (values.isPrimary) {
        await tx.gymBranch.updateMany({ where: { gymId: gym.id }, data: { isPrimary: false } });
      }
      await tx.gymBranch.create({ data: { gymId: gym.id, ...values } });
    });
    return this.present(gym.id);
  }

  async deleteBranch(ownerId: string, branchId: string) {
    const gym = await this.editableGym(ownerId);
    if (!UUID.test(branchId)) {
      throw new NotFoundException(BRANCH_NOT_FOUND);
    }
    const assigned = await this.prisma.member.count({ where: { branchId, gymId: gym.id } });
    if (assigned > 0) {
      throw new ConflictException(BRANCH_HAS_MEMBERS);
    }
    const removed = await this.prisma.gymBranch.deleteMany({ where: { id: branchId, gymId: gym.id } });
    if (removed.count !== 1) {
      throw new NotFoundException(BRANCH_NOT_FOUND);
    }
    return { deleted: true };
  }

  private async present(gymId: string) {
    const gym = await this.prisma.gym.findUniqueOrThrow({
      where: { id: gymId },
      include: {
        configuration: true,
        holidays: { orderBy: { holidayOn: 'asc' } },
        branches: { orderBy: { name: 'asc' } },
      },
    });
    const configuration = gym.configuration;
    return {
      gymId: gym.id,
      gymName: gym.gymName,
      description: gym.description,
      contact: gym.contact,
      contactEmail: gym.contactEmail,
      address: gym.address,
      mapsUrl: gym.mapsUrl,
      timing: gym.timing,
      logoValue: gym.logoValue,
      phone: configuration?.phone ?? null,
      publicEmail: configuration?.publicEmail ?? null,
      openingTime: configuration?.openingTime ?? null,
      closingTime: configuration?.closingTime ?? null,
      primaryColor: configuration?.primaryColor ?? '#111827',
      accentColor: configuration?.accentColor ?? '#2563eb',
      policies: configuration?.policies ?? null,
      facilities: configuration?.facilities ?? [],
      settings: settingsOf(configuration?.settings),
      holidays: gym.holidays.map((holiday) => ({
        id: holiday.id,
        name: holiday.name,
        holidayOn: holiday.holidayOn.toISOString().slice(0, 10),
        note: holiday.note,
      })),
      branches: gym.branches.map(presentBranch),
      maxBranches: await this.maxBranches(gym.id),
    };
  }

  private async maxBranches(gymId: string): Promise<number | null> {
    const rows = await this.prisma.subscription.findMany({
      where: { gymId },
      include: { plan: { select: { code: true } } },
    });
    return entitlementsFrom(rows, new Date()).maxBranches;
  }

  private async ownedGym(ownerId: string) {
    const gym = await this.prisma.gym.findUnique({ where: { ownerId } });
    if (!gym) {
      throw new NotFoundException('Gym was not found');
    }
    return gym;
  }

  private async editableGym(ownerId: string) {
    const gym = await this.ownedGym(ownerId);
    if (gym.status === 'archived') {
      throw new ConflictException(CONFIG_ARCHIVED);
    }
    return gym;
  }
}

function presentBranch(branch: {
  id: string;
  name: string;
  address: string;
  phone: string | null;
  isPrimary: boolean;
}) {
  return {
    id: branch.id,
    name: branch.name,
    address: branch.address,
    phone: branch.phone,
    isPrimary: branch.isPrimary,
  };
}

function settingsOf(value: unknown): Record<string, string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return {};
  }
  const settings: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === 'string') {
      settings[key] = entry;
    }
  }
  return settings;
}
