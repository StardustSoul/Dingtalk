import { IsOptional, IsNumber, IsString } from 'class-validator';

export class SyncWecomDto {
  @IsOptional() 
  @IsNumber() 
  deptId?: number;
  
  @IsOptional() 
  @IsString() 
  userId?: string;
}