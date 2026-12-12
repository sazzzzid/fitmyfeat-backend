import { Injectable } from '@nestjs/common';
import { PrismaService } from '../persistence/prisma/prisma.service.js';
import { windowFor } from './rate-limit-window.js';
import type { RateLimitCount, RateLimitStore } from './rate-limit.store.js';

/** Expired windows are deleted on roughly one hit in this many. */
const CLEANUP_EVERY = 200;

@Injectable()
export class PostgresRateLimitStore implements RateLimitStore {
  constructor(private readonly prisma: PrismaService) {}

  async hit(
    key: string,
    windowMs: number,
    now = new Date(),
  ): Promise<RateLimitCount> {
    const window = windowFor(now, windowMs);
    const rows = await this.prisma.$queryRaw<Array<{ count: number }>>`
      INSERT INTO "rate_limit_buckets" ("key", "window_start", "count", "expires_at")
      VALUES (${key}, ${window.start}, 1, ${window.end})
      ON CONFLICT ("key", "window_start")
      DO UPDATE SET "count" = "rate_limit_buckets"."count" + 1
      RETURNING "count"
    `;
    if (Math.random() * CLEANUP_EVERY < 1) {
      void this.prisma
        .$executeRaw`DELETE FROM "rate_limit_buckets" WHERE "expires_at" < now()`.catch(
        () => undefined,
      );
    }
    return { count: Number(rows[0]?.count ?? 1), resetAt: window.end };
  }

  async peek(
    key: string,
    windowMs: number,
    now = new Date(),
  ): Promise<RateLimitCount> {
    const window = windowFor(now, windowMs);
    const rows = await this.prisma.$queryRaw<Array<{ count: number }>>`
      SELECT "count" FROM "rate_limit_buckets"
      WHERE "key" = ${key} AND "window_start" = ${window.start}
    `;
    return { count: Number(rows[0]?.count ?? 0), resetAt: window.end };
  }

  async reset(key: string): Promise<void> {
    await this.prisma
      .$executeRaw`DELETE FROM "rate_limit_buckets" WHERE "key" = ${key}`;
  }
}
