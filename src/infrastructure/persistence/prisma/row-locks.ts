import type { Prisma } from '@prisma/client';

export async function lockGymRow(
  tx: Prisma.TransactionClient,
  gymId: string,
): Promise<void> {
  await tx.$queryRaw`SELECT "id" FROM "gyms" WHERE "id" = ${gymId}::uuid FOR UPDATE`;
}

export async function lockRoleRow(
  tx: Prisma.TransactionClient,
  roleId: string,
): Promise<void> {
  await tx.$queryRaw`SELECT "id" FROM "roles" WHERE "id" = ${roleId}::uuid FOR UPDATE`;
}
