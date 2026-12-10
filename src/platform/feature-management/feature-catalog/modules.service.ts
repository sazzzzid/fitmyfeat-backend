import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../infrastructure/persistence/prisma/prisma.service.js';
import { PLATFORM_MODULES } from './module-rules.js';

@Injectable()
export class ModulesService {
  constructor(private readonly prisma: PrismaService) {}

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
}
