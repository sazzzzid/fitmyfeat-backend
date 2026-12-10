import { Allow, IsOptional } from 'class-validator';

export class ClientLogDto {
  @Allow()
  level?: unknown;

  @Allow()
  message?: unknown;

  @IsOptional()
  @Allow()
  path?: unknown;
}

export class BackupDto {
  @Allow()
  label?: unknown;

  @Allow()
  status?: unknown;

  @IsOptional()
  @Allow()
  note?: unknown;
}

export class RestoreDto {
  @Allow()
  backupId?: unknown;

  @Allow()
  confirmation?: unknown;

  @IsOptional()
  @Allow()
  note?: unknown;
}

export class DeploymentDto {
  @Allow()
  environmentLabel?: unknown;

  @Allow()
  version?: unknown;

  @IsOptional()
  @Allow()
  note?: unknown;
}

export class IncidentDto {
  @Allow()
  title?: unknown;

  @Allow()
  severity?: unknown;

  @Allow()
  summary?: unknown;
}
