import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import { StaffService } from './staff.service.js';
import { parseProfile } from './staff-record-rules.js';

const GYM_NOT_ACTIVE = 'Staff management requires an active gym';
const STAFF_NOT_FOUND = 'Staff member was not found';

const staffInclude = { user: { select: { email: true } }, template: { select: { name: true } } } as const;

@Injectable()
export class StaffRecordsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly staff: StaffService,
  ) {}

  async roster(callerId: string, kind: 'trainer' | 'reception' | 'manager') {
    const gymId = await this.activeGym(callerId);
    const rows = await this.prisma.staffMember.findMany({
      where: {
        gymId,
        ...(kind === 'manager' ? { template: { name: 'Manager' } } : { title: kind }),
      },
      include: staffInclude,
      orderBy: { fullName: 'asc' },
    });
    return { staff: rows.map(presentStaff) };
  }

  async profile(callerId: string, staffId: string) {
    const gymId = await this.activeGym(callerId);
    return presentStaff(await this.load(gymId, staffId));
  }

  async updateProfile(callerId: string, staffId: string, body: object) {
    const values = parseProfile(body);
    const gymId = await this.activeGym(callerId);
    const row = await this.load(gymId, staffId);
    await this.prisma.staffMember.update({ where: { id: row.id }, data: values });
    return this.profile(callerId, row.id);
  }

  private async load(gymId: string, staffId: string) {
    if (!isUUID(staffId)) {
      throw new NotFoundException(STAFF_NOT_FOUND);
    }
    const row = await this.prisma.staffMember.findFirst({ where: { id: staffId, gymId }, include: staffInclude });
    if (!row) {
      throw new NotFoundException(STAFF_NOT_FOUND);
    }
    return row;
  }

  private async activeGym(callerId: string): Promise<string> {
    const gym = await this.staff.gymForCaller(callerId);
    if (gym.status !== 'active') {
      throw new ConflictException(GYM_NOT_ACTIVE);
    }
    return gym.id;
  }
}

function presentStaff(staff: {
  id: string;
  fullName: string;
  title: string;
  canView: boolean;
  canCreate: boolean;
  canManage: boolean;
  disabledAt: Date | null;
  phone: string | null;
  bio: string | null;
  createdAt: Date;
  user: { email: string };
  template: { name: string };
}) {
  return {
    id: staff.id,
    email: staff.user.email,
    fullName: staff.fullName,
    title: staff.title,
    template: staff.template.name,
    view: staff.canView,
    create: staff.canCreate,
    manage: staff.canManage,
    disabled: staff.disabledAt !== null,
    phone: staff.phone,
    bio: staff.bio,
    createdAt: staff.createdAt.toISOString(),
  };
}
