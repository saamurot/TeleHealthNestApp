import { IsIn, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class DownloadPdfDto {
  @IsString()
  @IsNotEmpty()
  html: string;

  @IsString()
  @IsOptional()
  @IsIn(['l', 'p'])
  type: 'l' | 'p';
}
