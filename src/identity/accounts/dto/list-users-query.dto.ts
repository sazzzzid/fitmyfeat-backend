import { IsOptional, IsString } from 'class-validator';
import { PageQueryDto } from '../../../shared/http/pagination/page-query.dto.js';
import { QUERY_INVALID } from '../../../shared/http/pagination/list-query.js';

export class ListUsersQueryDto extends PageQueryDto {
  @IsOptional()
  @IsString({ message: QUERY_INVALID })
  q?: string;
}
