import { Global, Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { TokenManagerService } from './token-manager.service';

@Global()
@Module({
  imports: [HttpModule],
  providers: [TokenManagerService],
  exports: [TokenManagerService, HttpModule],
})
export class CommonModule {}