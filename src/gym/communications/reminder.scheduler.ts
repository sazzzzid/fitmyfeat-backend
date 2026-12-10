import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import { CommunicationsService } from './communications.service.js';

@Injectable()
export class ReminderScheduler {
  constructor(
    private readonly communications: CommunicationsService,
    private readonly prisma: PrismaService,
  ) {}

  @Cron('0 0 * * *', { timeZone: 'UTC' })
  async runDaily(): Promise<void> {
    const startedAt = new Date();
    try {
      await this.communications.runForActiveGyms();
      await this.recordJob('succeeded', startedAt);
    } catch (error) {
      await this.recordJob('failed', startedAt);
      throw error;
    }
  }

  private async recordJob(status: 'succeeded' | 'failed', startedAt: Date): Promise<void> {
    const table = this.prisma.platformJobRun;
    if (!table || typeof table.create !== 'function') {
      return;
    }
    try {
      await table.create({
        data: { code: 'daily_reminders', status, startedAt, finishedAt: new Date() },
      });
    } catch {
      return;
    }
  }
}
