import { IsString, IsBoolean, IsOptional, IsUrl } from 'class-validator';

export class CreateRobotDto {
  @IsString()
  name: string;

  @IsUrl({}, { message: '请输入有效的 Webhook 地址' })
  webhookUrl: string;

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
