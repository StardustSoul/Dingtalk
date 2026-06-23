import { CreateRobotDto } from './create-robot.dto';
import { IsString, IsBoolean, IsOptional } from 'class-validator';

export class UpdateRobotDto implements Partial<CreateRobotDto> {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  webhookUrl?: string;

  @IsOptional()
  @IsString()
  secret?: string;

  @IsOptional()
  @IsString()
  keyword?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsString()
  description?: string;
}
