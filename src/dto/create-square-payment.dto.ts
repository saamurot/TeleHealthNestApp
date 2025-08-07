import { IsNotEmpty, IsNumber, IsString } from 'class-validator';

export class CreateSquarePaymentDto {
  @IsString()
  @IsNotEmpty()
  nonce: string;

  @IsNumber()
  @IsNotEmpty()
  amount: number;
}
