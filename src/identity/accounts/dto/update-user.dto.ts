import { Allow } from 'class-validator';

export class AssignOrganizationDto {
  @Allow()
  organizationId?: unknown;
}

export class UpdateUserDto {
  @Allow()
  displayName?: unknown;

  @Allow()
  contact?: unknown;
}
