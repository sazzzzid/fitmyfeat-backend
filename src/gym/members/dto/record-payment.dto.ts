import { IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { PAYMENT_INVALID } from '../member-values.js';

const message = PAYMENT_INVALID;

export class RecordPaymentDto {
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 }, { message })
  @Min(0, { message })
  amountReceived?: number;

  @IsOptional()
  @IsString({ message })
  paidOn?: string;

  @IsOptional()
  @IsString({ message })
  method?: string;
}
