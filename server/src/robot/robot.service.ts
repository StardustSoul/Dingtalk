import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Robot, RobotDocument } from './robot.schema';
import { CreateRobotDto } from './dto/create-robot.dto';
import { UpdateRobotDto } from './dto/update-robot.dto';

@Injectable()
export class RobotService {
  constructor(
    @InjectModel(Robot.name) private robotModel: Model<RobotDocument>,
  ) {}

  /** 获取所有机器人 */
  async findAll(): Promise<RobotDocument[]> {
    return this.robotModel.find().sort({ createdAt: -1 }).exec();
  }

  /** 获取单个机器人 */
  async findOne(id: string): Promise<RobotDocument> {
    const robot = await this.robotModel.findById(id).exec();
    if (!robot) {
      throw new NotFoundException(`机器人 ${id} 不存在`);
    }
    return robot;
  }

  /** 创建机器人 */
  async create(dto: CreateRobotDto): Promise<RobotDocument> {
    const created = new this.robotModel(dto);
    return created.save();
  }

  /** 更新机器人 */
  async update(id: string, dto: UpdateRobotDto): Promise<RobotDocument> {
    const updated = await this.robotModel
      .findByIdAndUpdate(id, dto, { new: true })
      .exec();
    if (!updated) {
      throw new NotFoundException(`机器人 ${id} 不存在`);
    }
    return updated;
  }

  /** 删除机器人 */
  async remove(id: string): Promise<{ message: string }> {
    const result = await this.robotModel.findByIdAndDelete(id).exec();
    if (!result) {
      throw new NotFoundException(`机器人 ${id} 不存在`);
    }
    return { message: '删除成功' };
  }
}
