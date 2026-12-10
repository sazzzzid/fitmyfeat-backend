import { Allow, IsBoolean, IsInt, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { PRODUCT_VALUES_INVALID } from '../member-values.js';

const message = PRODUCT_VALUES_INVALID;

export class MembershipProductDto {
  @IsOptional()
  @IsString({ message })
  name?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 }, { message })
  @Min(0, { message })
  price?: number;

  @IsOptional()
  @IsInt({ message })
  durationDays?: number;

  @IsOptional()
  @Allow()
  planInterval?: unknown;

  @IsOptional()
  @Allow()
  benefits?: unknown;

  @IsOptional()
  @Allow()
  rules?: unknown;

  @IsOptional()
  @IsBoolean({ message })
  isActive?: boolean;
}
