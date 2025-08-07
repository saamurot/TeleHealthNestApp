import { IsNotEmpty, IsString } from 'class-validator';

export class StartVonageArchiveDto {
  @IsString()
  @IsNotEmpty()
  sessionId: string;

  @IsString()
  @IsNotEmpty()
  archiveName: string;
}
