import { ConflictException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

export const MEMBER_CODE_UNAVAILABLE = 'Member code is not available';
export const MEMBER_CODE_PREFIX = 'MEM-';

export function presentMemberCode(code: string): string {
  return code.startsWith(MEMBER_CODE_PREFIX) ? code : `${MEMBER_CODE_PREFIX}${code}`;
}

export async function allocateMemberCode(
  tx: Prisma.TransactionClient,
  gymId: string,
): Promise<string> {
  const rows = await tx.member.findMany({
    where: { gymId },
    select: { memberCode: true },
  });
  const used = new Set(rows.map((row) => row.memberCode));
  for (let value = 1; value <= 9999; value += 1) {
    const code = value.toString().padStart(4, '0');
    if (!used.has(code)) {
      return code;
    }
  }
  throw new ConflictException(MEMBER_CODE_UNAVAILABLE);
}
