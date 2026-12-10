import type { Prisma } from '@prisma/client';

export async function lockGymRow(tx: Prisma.TransactionClient, gymId: string): Promise<void> {
  await tx.$queryRaw`SELECT "id" FROM "gyms" WHERE "id" = ${gymId}::uuid FOR UPDATE`;
}
