import { IsOptional, IsString } from 'class-validator';
import { OptionalDayRangeDto } from '../../../shared/http/pagination/page-query.dto.js';

export class AuditLogQueryDto extends OptionalDayRangeDto {
  @IsOptional()
  @IsString()
  scope?: string;
}
