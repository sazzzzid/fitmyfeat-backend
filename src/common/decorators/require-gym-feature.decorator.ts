import { SetMetadata } from '@nestjs/common';
import type { GymFeaturePermission } from '../constants/permissions.js';

export const GYM_FEATURE_KEY = 'gymFeature';

export const RequireGymFeature = (feature: GymFeaturePermission) =>
  SetMetadata(GYM_FEATURE_KEY, feature);
