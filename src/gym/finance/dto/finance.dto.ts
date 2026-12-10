import { IsNumber, IsOptional, IsString } from 'class-validator';
import { OptionalDayRangeDto, PageQueryDto } from '../../../shared/http/pagination/page-query.dto.js';
import { QUERY_INVALID } from '../../../shared/http/pagination/list-query.js';
import {
  EXPENSE_VALUES_INVALID,
  FINANCE_FILTER_INVALID,
  FINANCE_RANGE_INVALID,
} from '../finance-values.js';
import { SETTLEMENT_MONTH_INVALID } from '../../../platform/finance/public.js';

export class FinanceRangeDto {
  @IsOptional()
  @IsString({ message: FINANCE_RANGE_INVALID })
  from?: string;

  @IsOptional()
  @IsString({ message: FINANCE_RANGE_INVALID })
  to?: string;
}

export class ChargeFilterDto extends OptionalDayRangeDto {
  @IsOptional()
  @IsString({ message: FINANCE_FILTER_INVALID })
  status?: string;

  @IsOptional()
  @IsString({ message: QUERY_INVALID })
  gymId?: string;
}

export class OutstandingQueryDto extends PageQueryDto {
  @IsOptional()
  @IsString({ message: QUERY_INVALID })
  q?: string;
}

export class TransactionsQueryDto extends OptionalDayRangeDto {
  @IsOptional()
  @IsString({ message: FINANCE_FILTER_INVALID })
  kind?: string;

  @IsOptional()
  @IsString({ message: FINANCE_FILTER_INVALID })
  method?: string;

  @IsOptional()
  @IsString({ message: FINANCE_FILTER_INVALID })
  sort?: string;

  @IsOptional()
  @IsString({ message: QUERY_INVALID })
  q?: string;
}

export class SettlementDto {
  @IsOptional()
  @IsString({ message: SETTLEMENT_MONTH_INVALID })
  month?: string;
}

export class ExpenseDto {
  @IsOptional()
  @IsString({ message: EXPENSE_VALUES_INVALID })
  category?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 }, { message: EXPENSE_VALUES_INVALID })
  amount?: number;

  @IsOptional()
  @IsString({ message: EXPENSE_VALUES_INVALID })
  paidOn?: string;

  @IsOptional()
  @IsString({ message: EXPENSE_VALUES_INVALID })
  notes?: string | null;
}
