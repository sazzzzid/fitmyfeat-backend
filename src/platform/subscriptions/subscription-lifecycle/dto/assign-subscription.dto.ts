import { Allow, IsOptional, IsString } from 'class-validator';

const message = 'Plan selection is not valid';

export class AssignSubscriptionDto {
  @IsString({ message })
  planCode?: string;

  @IsOptional()
  @Allow()
  trial?: unknown;
}

export class ChangeSubscriptionDto {
  @IsString({ message })
  planCode?: string;
}
