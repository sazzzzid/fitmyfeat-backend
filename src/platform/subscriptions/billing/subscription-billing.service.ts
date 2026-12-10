import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@prisma/client';
import { commissionPaise } from '../../finance/platform-finance-values.js';

type Tx = Prisma.TransactionClient;

@Injectable()
export class SubscriptionBillingService {
  constructor(private readonly config: ConfigService) {}

  async recordPaidCharge(
    tx: Tx,
    input: {
      gymId: string;
      subscriptionId: string;
      amountPaise: number;
      recordedAt: Date;
    },
  ): Promise<void> {
    const commissionPercent = this.percent();
    await tx.platformCharge.create({
      data: {
        gymId: input.gymId,
        subscriptionId: input.subscriptionId,
        amountPaise: input.amountPaise,
        commissionPercent,
        commissionPaise: commissionPaise(input.amountPaise, commissionPercent),
        status: 'paid',
        recordedAt: input.recordedAt,
      },
    });
  }

  private percent(): number {
    return this.config.get<number>('commissionPercent') ?? 0;
  }
}
