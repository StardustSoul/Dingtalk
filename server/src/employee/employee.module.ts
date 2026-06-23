import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import { Staff, StaffSchema } from './schemas/staff.schema';
import { StaffController } from './staff.controller';
import { StaffService } from './staff.service';
import { DingtalkClientService } from './dingtalk-client.service';
import { WecomClientService } from './wecom-client.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      {
        name: Staff.name,
        schema: StaffSchema,
      },
    ]),
  ],
  controllers: [StaffController],
  providers: [
    StaffService,
    DingtalkClientService,
    WecomClientService,
  ],
  exports: [
    StaffService,
    DingtalkClientService,
    WecomClientService,
  ],
})
export class EmployeeModule {}