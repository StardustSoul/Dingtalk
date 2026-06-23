import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
} from '@nestjs/common';
import { RobotService } from './robot.service';
import { CreateRobotDto } from './dto/create-robot.dto';
import { UpdateRobotDto } from './dto/update-robot.dto';

@Controller('robots')
export class RobotController {
  constructor(private readonly robotService: RobotService) {}

  /** GET /api/robots — 获取所有机器人 */
  @Get()
  findAll() {
    return this.robotService.findAll();
  }

  /** GET /api/robots/:id — 获取单个机器人 */
  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.robotService.findOne(id);
  }

  /** POST /api/robots — 创建机器人 */
  @Post()
  create(@Body() dto: CreateRobotDto) {
    return this.robotService.create(dto);
  }

  /** PATCH /api/robots/:id — 更新机器人 */
  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateRobotDto) {
    return this.robotService.update(id, dto);
  }

  /** DELETE /api/robots/:id — 删除机器人 */
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.robotService.remove(id);
  }
}
