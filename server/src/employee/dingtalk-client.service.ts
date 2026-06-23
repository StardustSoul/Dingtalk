import { Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { firstValueFrom } from 'rxjs';
import { AxiosResponse } from 'axios';
import { TokenManagerService } from '../common/token-manager.service';

/** 钉钉旧版 API 基础域名 */
const DINGTALK_API_HOST = 'https://oapi.dingtalk.com';

/** 钉钉通讯录用户信息（统一 camelCase 输出） */
export interface DingTalkUserInfo {
  userId: string;
  unionId?: string;
  name: string;
  mobile: string;
  email?: string;
  title?: string;
  avatar?: string;
  deptIdList?: number[];
  active?: boolean;
  [key: string]: any;
}

@Injectable()
export class DingtalkClientService {
  private readonly logger = new Logger(DingtalkClientService.name);

  constructor(
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
    private readonly tokenManager: TokenManagerService,
  ) {}

  // ============================================================
  // 🔑 获取 access_token
  // ============================================================

  private async getAccessToken(): Promise<string> {
    const appKey = this.configService.get<string>('DINGTALK_APP_KEY');
    const appSecret = this.configService.get<string>('DINGTALK_APP_SECRET');

    if (!appKey || !appSecret) {
      throw new Error('缺少 DINGTALK_APP_KEY 或 DINGTALK_APP_SECRET');
    }

    return this.tokenManager.getDingTalkToken(appKey, appSecret);
  }

  /** 检查凭证是否已配置 */
  hasCredentials(): boolean {
    const appKey = this.configService.get<string>('DINGTALK_APP_KEY');
    const appSecret = this.configService.get<string>('DINGTALK_APP_SECRET');
    return !!(appKey && appSecret);
  }

  // ============================================================
  // 📋 用户 CRUD（旧版 oapi.dingtalk.com）
  // ============================================================

  /**
   * 获取用户详情
   * GET https://oapi.dingtalk.com/user/get?access_token=TOKEN&userid=ID
   */
  async getUser(userId: string): Promise<DingTalkUserInfo> {
    const token = await this.getAccessToken();

    const { data }: AxiosResponse<any> = await firstValueFrom(
      this.httpService.get(`${DINGTALK_API_HOST}/user/get`, {
        params: { access_token: token, userid: userId },
      }),
    );

    this.ensureSuccess(data);
    return this.normalizeUser(data);
  }

  /**
   * 创建用户
   * POST https://oapi.dingtalk.com/user/create?access_token=TOKEN
   */
  async createUser(params: {
    name: string;
    mobile: string;
    deptIdList: number[];
    email?: string;
    position?: string;
  }) {
    const token = await this.getAccessToken();

    const body: Record<string, any> = {
      name: params.name,
      mobile: params.mobile,
      department: params.deptIdList,
    };
    if (params.email) body.email = params.email;
    if (params.position) body.position = params.position;

    const { data }: AxiosResponse<any> = await firstValueFrom(
      this.httpService.post(
        `${DINGTALK_API_HOST}/user/create?access_token=${token}`,
        body,
        { headers: { 'Content-Type': 'application/json' } },
      ),
    );

    this.ensureSuccess(data);
    return data;
  }

  /**
   * 更新用户
   * POST https://oapi.dingtalk.com/user/update?access_token=TOKEN
   */
  async updateUser(
    userId: string,
    params: {
      name?: string;
      mobile?: string;
      deptIdList?: number[];
      email?: string;
      position?: string;
    },
  ) {
    const token = await this.getAccessToken();

    const body: Record<string, any> = { userid: userId };
    if (params.name) body.name = params.name;
    if (params.mobile) body.mobile = params.mobile;
    if (params.deptIdList) body.department = params.deptIdList;
    if (params.email) body.email = params.email;
    if (params.position) body.position = params.position;

    const { data }: AxiosResponse<any> = await firstValueFrom(
      this.httpService.post(
        `${DINGTALK_API_HOST}/user/update?access_token=${token}`,
        body,
        { headers: { 'Content-Type': 'application/json' } },
      ),
    );

    this.ensureSuccess(data);
    return data;
  }

  /**
   * 删除用户
   * GET https://oapi.dingtalk.com/user/delete?access_token=TOKEN&userid=ID
   */
  async deleteUser(userId: string) {
    const token = await this.getAccessToken();

    const { data }: AxiosResponse<any> = await firstValueFrom(
      this.httpService.get(`${DINGTALK_API_HOST}/user/delete`, {
        params: { access_token: token, userid: userId },
      }),
    );

    this.ensureSuccess(data);
    return data;
  }

  // ============================================================
  // 📄 部门与用户列表（同步功能需要）
  // ============================================================

  /**
   * 获取部门用户列表
   * GET https://oapi.dingtalk.com/user/list?access_token=TOKEN&department_id=DEPT_ID
   */
  async getUserList(
    deptId: number,
    _cursor: number = 0,
    _size: number = 100,
  ): Promise<{
    hasMore: boolean;
    nextCursor: number;
    list: DingTalkUserInfo[];
  }> {
    const token = await this.getAccessToken();

    const { data }: AxiosResponse<any> = await firstValueFrom(
      this.httpService.get(`${DINGTALK_API_HOST}/user/list`, {
        params: { access_token: token, department_id: deptId },
      }),
    );

    this.ensureSuccess(data);

    const users = (data.userlist || []).map((u: any) => this.normalizeUser(u));

    // 旧 API 无分页，一次返回所有
    return {
      hasMore: false,
      nextCursor: 0,
      list: users,
    };
  }

  /**
   * 获取部门下所有用户（自动循环分页）
   */
  async getAllUsersInDept(deptId: number): Promise<DingTalkUserInfo[]> {
    const allUsers: DingTalkUserInfo[] = [];
    let cursor = 0;
    let hasMore = true;

    while (hasMore) {
      const res = await this.getUserList(deptId, cursor, 100);
      allUsers.push(...res.list);
      hasMore = res.hasMore;
      cursor = res.nextCursor;
    }

    this.logger.log(`部门 ${deptId} 共获取 ${allUsers.length} 个用户`);
    return allUsers;
  }

  /**
   * 获取子部门列表
   * GET https://oapi.dingtalk.com/department/list?access_token=TOKEN&id=PARENT_ID
   */
  async getSubDepartments(parentId: number = 1): Promise<
    { deptId: number; name: string; parentId: number }[]
  > {
    const token = await this.getAccessToken();

    const { data }: AxiosResponse<any> = await firstValueFrom(
      this.httpService.get(`${DINGTALK_API_HOST}/department/list`, {
        params: { access_token: token, id: parentId },
      }),
    );

    this.ensureSuccess(data);

    return (data.department || []).map((d: any) => ({
      deptId: d.id,
      name: d.name,
      parentId: d.parentid,
    }));
  }

  /**
   * 获取根部门下的第一个子部门 ID（用于自动发现部门）
   */
  async getFirstDeptId(): Promise<number | null> {
    const depts = await this.getSubDepartments(1);
    if (depts.length === 0) {
      this.logger.warn('未找到任何部门，请先在钉钉管理后台创建部门');
      return null;
    }
    this.logger.log(`自动获取到部门: ${depts[0].name} (${depts[0].deptId})`);
    return depts[0].deptId;
  }

  // ============================================================
  // 🔄 数据格式化
  // ============================================================

  /**
   * 将旧版 API 的 snake_case 字段统一转为 camelCase
   */
  private normalizeUser(raw: any): DingTalkUserInfo {
    return {
      userId: raw.userid,
      unionId: raw.unionid || '',
      name: raw.name,
      mobile: raw.mobile || '',
      email: raw.email || '',
      title: raw.position || '',
      avatar: raw.avatar || '',
      deptIdList: raw.department || [],
      active: raw.active !== false,
      ...raw, // 保留原始字段
    };
  }

  // ============================================================
  // 🛡️ 错误处理
  // ============================================================

  /**
   * 统一错误处理
   *
   * 旧版 API：成功时 { errcode: 0 }，失败时 { errcode: xxx, errmsg: "..." }
   */
  private ensureSuccess(data: any) {
    if (data?.errcode !== undefined && data.errcode !== 0) {
      throw new Error(
        `钉钉接口调用失败: [${data.errcode}] ${data.errmsg || 'unknown error'}`,
      );
    }
  }
}
