import type { GymStatus } from '../../common/constants/gym-status.js';

export const ORGANIZATION_VALUES_INVALID = 'Organization values are not valid';
export const ORGANIZATION_NOT_FOUND = 'Organization was not found';
export const STATUS_CHANGE_NOT_ALLOWED =
  'Organization status does not allow this change';
export const ORGANIZATION_ARCHIVED = 'Organization is archived';
export const INFORMATION_INCOMPLETE = 'Organization information is incomplete';
export const ORGANIZATION_NOT_VERIFIED = 'Organization is not verified';
export const OWNER_NOT_FOUND = 'Owner was not found';
export const OWNER_ACCOUNT_REQUIRED = 'Owner account is required';
export const OWNER_ALREADY_ASSIGNED = 'Owner is already assigned';
export const GYM_ALREADY_EXISTS = 'Gym already exists';

export type OrganizationChange =
  | 'activate'
  | 'deactivate'
  | 'suspend'
  | 'restore'
  | 'archive';

const FROM: Record<OrganizationChange, readonly GymStatus[]> = {
  activate: ['pending'],
  deactivate: ['active'],
  suspend: ['active'],
  restore: ['inactive', 'suspended', 'archived'],
  archive: ['inactive'],
};

export function statusAfter(
  current: GymStatus,
  change: OrganizationChange,
): GymStatus | null {
  if (!FROM[change].includes(current)) {
    return null;
  }
  if (change === 'activate' || change === 'restore') {
    return 'active';
  }
  if (change === 'deactivate') {
    return 'inactive';
  }
  if (change === 'suspend') {
    return 'suspended';
  }
  return 'archived';
}

export function informationIsComplete(gym: {
  gymName: string | null;
  address: string | null;
  contact: string | null;
  timing: string | null;
  logoValue: string | null;
}): boolean {
  return [gym.gymName, gym.address, gym.contact, gym.timing, gym.logoValue].every(
    (value) => typeof value === 'string' && value.length >= 1,
  );
}
