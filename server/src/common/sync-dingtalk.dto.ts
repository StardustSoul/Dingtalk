import { IsOptional, IsNumber, IsString } from 'class-validator';

export class SyncDingtalkDto {
  @IsOptional()
  @IsNumber()
  deptId?: number;

  @IsOptional()
  @IsString()
  userId?: string;
}