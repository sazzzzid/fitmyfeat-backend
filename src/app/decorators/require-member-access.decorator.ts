import { SetMetadata } from '@nestjs/common';
import type { GymFeaturePermission } from '../../platform/access-control/permissions.js';

export const MEMBER_ACCESS_KEY = 'memberAccess';

export type MemberAccess = 'view' | 'create' | 'manage';

export interface MemberAccessRule {
  access: MemberAccess;
  feature: GymFeaturePermission;
}

export const RequireMemberAccess = (
  access: MemberAccess,
  feature: GymFeaturePermission = 'manage_members',
) => SetMetadata(MEMBER_ACCESS_KEY, { access, feature } satisfies MemberAccessRule);
