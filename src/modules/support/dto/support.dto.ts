import { Allow, IsOptional } from 'class-validator';

export class TicketQueryDto {
  @IsOptional()
  @Allow()
  status?: string;

  @IsOptional()
  @Allow()
  priority?: string;

  @IsOptional()
  @Allow()
  gymId?: string;
}

export class TicketBodyDto {
  @Allow()
  gymId?: unknown;

  @Allow()
  subject?: unknown;

  @Allow()
  body?: unknown;

  @IsOptional()
  @Allow()
  priority?: unknown;

  @IsOptional()
  @Allow()
  status?: unknown;

  @IsOptional()
  @Allow()
  assigneeUserId?: unknown;
}

export class ContentBodyDto {
  @IsOptional()
  @Allow()
  title?: unknown;

  @IsOptional()
  @Allow()
  body?: unknown;

  @IsOptional()
  @Allow()
  version?: unknown;

  @IsOptional()
  @Allow()
  code?: unknown;

  @IsOptional()
  @Allow()
  status?: unknown;

  @IsOptional()
  @Allow()
  step?: unknown;

  @IsOptional()
  @Allow()
  gymId?: unknown;

  @IsOptional()
  @Allow()
  rating?: unknown;

  @IsOptional()
  @Allow()
  comment?: unknown;
}
