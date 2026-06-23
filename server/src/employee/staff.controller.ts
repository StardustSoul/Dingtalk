import { Controller, Get, Post, Body, Query, Param } from '@nestjs/common';
import { StaffService } from './staff.service';
import { SyncDingtalkDto } from '../common/sync-dingtalk.dto';
import { SyncWecomDto } from '../common/sync-wecom.dto';

@Controller('staff')
export class StaffController {
  constructor(private readonly staffService: StaffService) {}

  /**
   * 🎯 触发钉钉同步（核心入口）
   */
  @Post('/sync-from-dingtalk')
  async syncFromDingtalk(@Body() dto: SyncDingtalkDto) {
    return this.staffService.syncFromDingTalk(dto);
  }

  /**
   * 📄 员工列表（分页）
   */
  @Get()
  async findAll(
    @Query('page') page = '1',
    @Query('pageSize') pageSize = '20',
  ) {
    return this.staffService.findAll(
      Number(page),
      Number(pageSize),
    );
  }

  /**
   * 📊 员工总数
   */
  @Get('/count')
  async getCount() {
    const count = await this.staffService.getCount();
    return { count };
  }

  /**
   * 🔍 员工详情
   */
  @Get('/:id')
  async findOne(@Param('id') id: string) {
    return this.staffService.findOne(id);
  }

  @Post('/sync-from-wecom')
  async syncFromWecom(@Body() dto: SyncWecomDto) {
  return this.staffService.syncFromWeCom(dto);
  }
}