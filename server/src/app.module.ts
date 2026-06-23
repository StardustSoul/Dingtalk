import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { RobotModule } from './robot/robot.module';
import { CommonModule } from './common/common.module';
import { EmployeeModule } from "./employee/employee.module";
import { WecomModule } from "./wecom/wecom.module";

@Module({
  imports: [
    // 加载环境变量
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    // 连接 MongoDB（用户 Docker 已运行）
    MongooseModule.forRoot(process.env.MONGODB_URI || 'mongodb://localhost:27017/dingtalk-robot'),
    // 机器人模块
    RobotModule,
    // 员工模块
    EmployeeModule,
    WecomModule,
    // 通用模块
    CommonModule,
  ],
})
export class AppModule {}
