import { IsIn, IsOptional, IsString } from 'class-validator';
import { PageQueryDto } from '../../../../shared/http/pagination/page-query.dto.js';
import {
  SUBSCRIPTION_STATUSES,
  type ReportedSubscriptionStatus,
} from '../subscription-status.js';
import { QUERY_INVALID } from '../../../../shared/http/pagination/list-query.js';
import { SUBSCRIPTION_ERRORS } from '../subscription-errors.js';

export class ListSubscriptionsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsIn(SUBSCRIPTION_STATUSES, { message: SUBSCRIPTION_ERRORS.filterInvalid })
  status?: ReportedSubscriptionStatus;

  @IsOptional()
  @IsString({ message: QUERY_INVALID })
  q?: string;
}
