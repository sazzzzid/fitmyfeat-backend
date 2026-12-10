import type { Prisma } from '@prisma/client';
import {
  GYM_FEATURE_PERMISSIONS,
  type GymFeaturePermission,
} from '../../common/constants/permissions.js';

export async function ensureGymFeaturePermissions(
  tx: Prisma.TransactionClient,
  gymId: string,
): Promise<void> {
  const existing = await tx.gymFeaturePermission.findMany({
    where: { gymId },
    select: { permission: true },
  });
  const present = new Set(existing.map((row) => row.permission));
  const missing = GYM_FEATURE_PERMISSIONS.filter((name) => !present.has(name));
  if (missing.length === 0) {
    return;
  }
  await tx.gymFeaturePermission.createMany({
    data: missing.map((permission) => ({
      gymId,
      permission,
      enabled: false,
    })),
  });
}

export async function enableGymFeatures(
  tx: Prisma.TransactionClient,
  gymId: string,
  permissions: readonly GymFeaturePermission[],
): Promise<void> {
  await ensureGymFeaturePermissions(tx, gymId);
  await tx.gymFeaturePermission.updateMany({
    where: { gymId, permission: { in: [...permissions] } },
    data: { enabled: true },
  });
}
