import { IsBoolean, IsString } from 'class-validator';

export const GYM_PERMISSION_INVALID = 'Gym permission is not valid';

export class UpdateGymPermissionDto {
  @IsString({ message: GYM_PERMISSION_INVALID })
  permission?: string;

  @IsBoolean({ message: GYM_PERMISSION_INVALID })
  enabled?: boolean;
}
