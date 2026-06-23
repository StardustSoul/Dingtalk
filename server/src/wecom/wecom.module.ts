import { Module, forwardRef } from '@nestjs/common';
import { WecomCallbackController } from './wecom-callback.controller';
import { WecomCryptoService } from './wecom-crypto.service';
import { EmployeeModule } from '../employee/employee.module';

/**
 * 企业微信模块
 *
 * 包含：
 * - 回调 URL 验证和消息接收（WecomCallbackController）
 * - 消息加解密（WecomCryptoService）
 *
 * 依赖 EmployeeModule 以在收到通讯录变更时自动同步到本地数据库。
 */
@Module({
  imports: [forwardRef(() => EmployeeModule)],
  controllers: [WecomCallbackController],
  providers: [WecomCryptoService],
  exports: [WecomCryptoService],
})
export class WecomModule {}
