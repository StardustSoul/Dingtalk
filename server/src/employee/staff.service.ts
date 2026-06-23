import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Staff, StaffDocument } from './schemas/staff.schema';
import { DingtalkClientService } from './dingtalk-client.service';
import { WecomClientService } from './wecom-client.service';
import { SyncDingtalkDto } from '../common/sync-dingtalk.dto';
import { SyncWecomDto } from '../common/sync-wecom.dto';

@Injectable()
export class StaffService {
  private readonly logger = new Logger(StaffService.name);

  constructor(
    @InjectModel(Staff.name)
    private readonly staffModel: Model<StaffDocument>,
    private readonly dingtalkClient: DingtalkClientService,
    private readonly wecomClient: WecomClientService,
  ) {}

  /**
   * 🎯 核心：从钉钉同步用户数据到本地 MongoDB
   *
   * 三种模式：
   * - { userId }  → 同步单个用户
   * - { deptId }  → 同步指定部门全部用户
   * - {}          → 自动发现根部门，全量同步
   */
  async syncFromDingTalk(dto: SyncDingtalkDto) {
    // 检查凭证
    if (!this.dingtalkClient.hasCredentials()) {
      return {
        success: false,
        message: '钉钉应用凭证未配置，请在 .env 中设置 DINGTALK_APP_KEY 和 DINGTALK_APP_SECRET',
        total: 0,
      };
    }

    const users: any[] = [];

    try {
      // 1️⃣ 单用户同步
      if (dto.userId) {
        this.logger.log(`📌 同步单个用户: ${dto.userId}`);
        const user = await this.dingtalkClient.getUser(dto.userId);
        users.push(user);
      }

      // 2️⃣ 指定部门同步
      else if (dto.deptId) {
        this.logger.log(`📋 同步部门 ${dto.deptId} 的用户...`);
        const deptUsers = await this.dingtalkClient.getAllUsersInDept(dto.deptId);
        users.push(...deptUsers);
      }

      // 3️⃣ 自动发现根部门，全量同步
      else {
        const rootDeptId = await this.dingtalkClient.getFirstDeptId();
        if (!rootDeptId) {
          return {
            success: false,
            message: '未找到任何部门，请先在钉钉管理后台创建部门，或手动指定 deptId',
            total: 0,
          };
        }
        this.logger.log(`📋 自动同步根部门 ${rootDeptId} 的用户...`);
        const deptUsers = await this.dingtalkClient.getAllUsersInDept(rootDeptId);
        users.push(...deptUsers);
      }

      // 4️⃣ 逐个 upsert
      let syncedCount = 0;
      for (const user of users) {
        await this.upsertStaffFromDingTalk(user);
        syncedCount++;
      }

      this.logger.log(`✅ 同步完成：共 ${syncedCount} 个用户`);
      return {
        success: true,
        total: syncedCount,
      };
    } catch (error: any) {
      this.logger.error(`同步失败: ${error.message}`);
      return {
        success: false,
        message: error.message,
        total: 0,
      };
    }
  }

  /**
   * 🔁 将钉钉用户数据 upsert 到 MongoDB
   *
   * 新 API 返回 camelCase 字段：userId, unionId, deptIdList
   */
  private async upsertStaffFromDingTalk(user: any) {
    const filter = {
      platform: 'dingtalk',
      platformUserId: user.userId,  // ✅ 新版 camelCase
    };

    const update = {
      $set: {
        platform: 'dingtalk',
        platformUserId: user.userId,
        platformUnionId: user.unionId || '',
        name: user.name,
        mobile: user.mobile || '',
        email: user.email || '',
        departmentIds: (user.deptIdList || []).map(String),
        departmentNames: [],  // 部门名称需单独调用部门 API
        position: user.title || '',
        avatarUrl: user.avatar || '',
        status: user.active !== false ? 'active' : 'inactive',
        rawData: user,        // 完整保留平台原始数据
        syncedAt: new Date(),
      },
    };

    return this.staffModel.findOneAndUpdate(filter, update, {
      upsert: true,
      new: true,
    });
  }

  /**
   * 🎯 核心：从企业微信同步用户数据到本地 MongoDB
   *
   * 三种模式：
   * - { userId }  → 同步单个用户
   * - { deptId }  → 同步指定部门全部用户
   * - {}          → 自动发现根部门，全量同步
   */
  async syncFromWeCom(dto: SyncWecomDto) {
    if (!this.wecomClient.hasCredentials()) {
      return {
        success: false,
        message: '企业微信凭证未配置，请在 .env 中设置 WECOM_CORP_ID 和 WECOM_CORP_SECRET',
        total: 0,
      };
    }

    const users: any[] = [];

    try {
      // 1️⃣ 单用户同步
      if (dto.userId) {
        this.logger.log(`📌 同步单个企微用户: ${dto.userId}`);
        const user = await this.wecomClient.getUser(dto.userId);
        users.push(user);
      }

      // 2️⃣ 指定部门同步
      else if (dto.deptId) {
        this.logger.log(`📋 同步企微部门 ${dto.deptId} 的用户...`);
        const deptUsers = await this.wecomClient.getAllUsersInDept(dto.deptId);
        users.push(...deptUsers);
      }

      // 3️⃣ 自动发现根部门，全量同步
      else {
        const rootDeptId = await this.wecomClient.getFirstDeptId();
        if (!rootDeptId) {
          return {
            success: false,
            message: '未找到任何部门，请先在企微管理后台创建部门，或手动指定 deptId',
            total: 0,
          };
        }
        this.logger.log(`📋 自动同步企微根部门 ${rootDeptId} 的用户...`);
        const deptUsers = await this.wecomClient.getAllUsersInDept(rootDeptId);
        users.push(...deptUsers);
      }

      // 4️⃣ 逐个 upsert
      let syncedCount = 0;
      for (const user of users) {
        await this.upsertStaffFromWecom(user);
        syncedCount++;
      }

      this.logger.log(`✅ 企微同步完成：共 ${syncedCount} 个用户`);
      return {
        success: true,
        total: syncedCount,
      };
    } catch (error: any) {
      this.logger.error(`企微同步失败: ${error.message}`);
      return {
        success: false,
        message: error.message,
        total: 0,
      };
    }
  }

  /**
   * 🔁 将企微用户数据 upsert 到 MongoDB
   */
  private async upsertStaffFromWecom(user: any) {
    const filter = {
      platform: 'wecom',
      platformUserId: user.userId,
    };

    const update = {
      $set: {
        platform: 'wecom',
        platformUserId: user.userId,
        platformUnionId: '',              // 企微无 unionId
        name: user.name,
        mobile: user.mobile || '',
        email: user.email || '',
        departmentIds: (user.deptIdList || []).map(String),
        departmentNames: [],              // 部门名称需单独调用部门 API
        position: user.title || '',
        avatarUrl: user.avatar || '',
        status: user.active !== false ? 'active' : 'inactive',
        rawData: user,                    // 完整保留平台原始数据
        syncedAt: new Date(),
      },
    };

    return this.staffModel.findOneAndUpdate(filter, update, {
      upsert: true,
      new: true,
    });
  }

  /**
   * 📄 分页查询
   */
  async findAll(page = 1, pageSize = 20) {
    const skip = (page - 1) * pageSize;

    const [list, total] = await Promise.all([
      this.staffModel
        .find()
        .skip(skip)
        .limit(pageSize)
        .sort({ createdAt: -1 })
        .exec(),
      this.staffModel.countDocuments().exec(),
    ]);

    return { list, total, page, pageSize };
  }

  /**
   * 🔍 查询单个
   */
  async findOne(id: string) {
    return this.staffModel.findById(id).exec();
  }

  /**
   * 📊 总数
   */
  async getCount() {
    return this.staffModel.countDocuments().exec();
  }

  /**
   * 🗑 标记用户为已删除（企业微信回调专用）
   *
   * 企微没有提供"查询已删除用户"的 API，
   * 所以收到 delete_user 回调时软删除而非物理删除。
   */
  async markAsDeleted(platform: 'dingtalk' | 'wecom', platformUserId: string) {
    return this.staffModel.findOneAndUpdate(
      { platform, platformUserId },
      {
        $set: {
          status: 'deleted',
          syncedAt: new Date(),
        },
      },
      { new: true },
    );
  }

  /**
   * 🧹 清理已删除标记的用户（物理删除）
   *
   * 用于定期清理（可通过 cron 调用）
   */
  async purgeDeleted(platform?: 'dingtalk' | 'wecom') {
    const filter: any = { status: 'deleted' };
    if (platform) filter.platform = platform;
    const result = await this.staffModel.deleteMany(filter);
    return { purged: result.deletedCount };
  }
}
