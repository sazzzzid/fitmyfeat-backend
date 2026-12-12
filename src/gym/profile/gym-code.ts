import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

export const GYM_CODE_UNAVAILABLE = 'Gym code is not available';

export async function allocateGymCode(
  tx: Prisma.TransactionClient,
): Promise<string> {
  const rows = await tx.gym.findMany({ select: { gymCode: true } });
  const used = new Set(rows.map((row) => row.gymCode));
  for (let value = 1; value <= 9999; value += 1) {
    const code = value.toString().padStart(4, '0');
    if (!used.has(code)) {
      return code;
    }
  }
  throw new ConflictException(GYM_CODE_UNAVAILABLE);
}

let nextTestGymCode = 9999;

/**
 * Test helper for rows inserted outside gym create. Counts down from 9999,
 * so it never repeats within a run and does not meet allocateGymCode, which
 * counts up from 0001. A random code collided in property tests.
 */
export function testGymCode(): string {
  const code = nextTestGymCode;
  nextTestGymCode = nextTestGymCode <= 1 ? 9999 : nextTestGymCode - 1;
  return code.toString().padStart(4, '0');
}

export function isGymCodeCollision(error: unknown): boolean {
  return uniqueTargets(error).some(
    (target) =>
      target === 'gym_code' ||
      target === 'gymCode' ||
      target.includes('gym_code'),
  );
}

export function isOwnerIdCollision(error: unknown): boolean {
  return uniqueTargets(error).some(
    (target) =>
      target === 'owner_id' ||
      target === 'ownerId' ||
      target.includes('owner_id'),
  );
}

function uniqueTargets(error: unknown): string[] {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== 'P2002'
  ) {
    return [];
  }
  const names: string[] = [];
  const target = error.meta?.target;
  if (Array.isArray(target)) {
    names.push(...target.map(String));
  } else if (typeof target === 'string') {
    names.push(target);
  }
  const named = error.message.match(/constraint: `([^`]+)`/);
  if (named) {
    names.push(named[1]);
  }
  return names;
}
