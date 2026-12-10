export const GYM_STATUSES = [
  'setup_in_progress',
  'pending',
  'active',
  'inactive',
  'suspended',
  'archived',
] as const;

export type GymStatus = (typeof GYM_STATUSES)[number];
