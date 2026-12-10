import { SetMetadata } from '@nestjs/common';
import type { GymFeaturePermission } from '../../platform/access-control/permissions.js';

export const GYM_FEATURE_KEY = 'gymFeature';

export const RequireGymFeature = (feature: GymFeaturePermission) =>
  SetMetadata(GYM_FEATURE_KEY, feature);
