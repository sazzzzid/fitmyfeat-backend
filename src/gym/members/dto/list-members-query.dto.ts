import { IsIn, IsOptional, IsString } from 'class-validator';
import { ACCOUNT_STATUSES } from '../records/member-record-rules.js';
import { PageQueryDto } from '../../../shared/http/pagination/page-query.dto.js';
import { QUERY_INVALID } from '../../../shared/http/pagination/list-query.js';
import {
  MEMBER_FILTERS,
  MEMBER_FILTER_INVALID,
  type MemberFilter,
} from '../member-values.js';

export class ListMembersQueryDto extends PageQueryDto {
  @IsOptional()
  @IsIn(MEMBER_FILTERS, { message: MEMBER_FILTER_INVALID })
  status?: MemberFilter;

  @IsOptional()
  @IsString({ message: QUERY_INVALID })
  q?: string;

  @IsOptional()
  @IsIn(ACCOUNT_STATUSES, { message: MEMBER_FILTER_INVALID })
  accountStatus?: (typeof ACCOUNT_STATUSES)[number];

  @IsOptional()
  @IsString({ message: QUERY_INVALID })
  tag?: string;
}
