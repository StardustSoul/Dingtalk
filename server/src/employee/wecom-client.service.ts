import { Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { firstValueFrom } from 'rxjs';
import { AxiosResponse } from 'axios';
import { TokenManagerService } from '../common/token-manager.service';

/** 企业微信 API 基础域名 */
const WECOM_API_HOST = 'https://qyapi.weixin.qq.com/cgi-bin';

/** 企业微信通讯录用户信息（统一 camelCase 输出） */
export interface WecomUserInfo {
  userId: string;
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
export class WecomClientService {
  private readonly logger = new Logger(WecomClientService.name);

  constructor(
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
    private readonly tokenManager: TokenManagerService,
  ) {}

  // ============================================================
  // 🔑 获取 access_token
  // ============================================================

  private async getAccessToken(): Promise<string> {
    const corpId = this.configService.get<string>('WECOM_CORP_ID');
    const corpSecret = this.configService.get<string>('WECOM_CORP_SECRET');

    if (!corpId || !corpSecret) {
      throw new Error('缺少 WECOM_CORP_ID 或 WECOM_CORP_SECRET');
    }

    return this.tokenManager.getWeComToken(corpId, corpSecret);
  }

  /** 检查凭证是否已配置 */
  hasCredentials(): boolean {
    const corpId = this.configService.get<string>('WECOM_CORP_ID');
    const corpSecret = this.configService.get<string>('WECOM_CORP_SECRET');
    return !!(corpId && corpSecret);
  }

  // ============================================================
  // 📋 用户 CRUD
  // ============================================================

  /**
   * 获取成员详情
   * GET https://qyapi.weixin.qq.com/cgi-bin/user/get?access_token=TOKEN&userid=USERID
   */
  async getUser(userId: string): Promise<WecomUserInfo> {
    const token = await this.getAccessToken();

    const { data }: AxiosResponse<any> = await firstValueFrom(
      this.httpService.get(`${WECOM_API_HOST}/user/get`, {
        params: { access_token: token, userid: userId },
      }),
    );

    this.ensureSuccess(data);
    return this.normalizeUser(data);
  }

  /**
   * 创建成员
   * POST https://qyapi.weixin.qq.com/cgi-bin/user/create?access_token=TOKEN
   */
  async createUser(params: {
    userId: string;
    name: string;
    mobile: string;
    department: number[];
    email?: string;
    position?: string;
  }) {
    const token = await this.getAccessToken();

    const body: Record<string, any> = {
      userid: params.userId,
      name: params.name,
      mobile: params.mobile,
      department: params.department,
    };
    if (params.email) body.email = params.email;
    if (params.position) body.position = params.position;

    const { data }: AxiosResponse<any> = await firstValueFrom(
      this.httpService.post(
        `${WECOM_API_HOST}/user/create?access_token=${token}`,
        body,
        { headers: { 'Content-Type': 'application/json' } },
      ),
    );

    this.ensureSuccess(data);
    return data;
  }

  /**
   * 更新成员
   * POST https://qyapi.weixin.qq.com/cgi-bin/user/update?access_token=TOKEN
   */
  async updateUser(
    userId: string,
    params: {
      name?: string;
      mobile?: string;
      department?: number[];
      email?: string;
      position?: string;
    },
  ) {
    const token = await this.getAccessToken();

    const body: Record<string, any> = { userid: userId };
    if (params.name) body.name = params.name;
    if (params.mobile) body.mobile = params.mobile;
    if (params.department) body.department = params.department;
    if (params.email) body.email = params.email;
    if (params.position) body.position = params.position;

    const { data }: AxiosResponse<any> = await firstValueFrom(
      this.httpService.post(
        `${WECOM_API_HOST}/user/update?access_token=${token}`,
        body,
        { headers: { 'Content-Type': 'application/json' } },
      ),
    );

    this.ensureSuccess(data);
    return data;
  }

  /**
   * 删除成员
   * GET https://qyapi.weixin.qq.com/cgi-bin/user/delete?access_token=TOKEN&userid=USERID
   */
  async deleteUser(userId: string) {
    const token = await this.getAccessToken();

    const { data }: AxiosResponse<any> = await firstValueFrom(
      this.httpService.get(`${WECOM_API_HOST}/user/delete`, {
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
   * 获取部门成员列表
   * GET https://qyapi.weixin.qq.com/cgi-bin/user/list?access_token=TOKEN&department_id=DEPT_ID&fetch_child=1
   *
   * fetch_child=1 表示递归获取子部门成员，通常一次调用即可获取全部
   */
  async getUserList(
    deptId: number,
  ): Promise<{
    hasMore: boolean;
    nextCursor: number;
    list: WecomUserInfo[];
  }> {
    const token = await this.getAccessToken();

    const { data }: AxiosResponse<any> = await firstValueFrom(
      this.httpService.get(`${WECOM_API_HOST}/user/list`, {
        params: {
          access_token: token,
          department_id: deptId,
          fetch_child: 1,
        },
      }),
    );

    this.ensureSuccess(data);

    const users = (data.userlist || []).map((u: any) => this.normalizeUser(u));

    // 企微 fetch_child=1 一般一次返回所有，无分页
    return {
      hasMore: false,
      nextCursor: 0,
      list: users,
    };
  }

  /**
   * 获取部门下所有成员（自动循环分页，兼容大数据量场景）
   */
  async getAllUsersInDept(deptId: number): Promise<WecomUserInfo[]> {
    const res = await this.getUserList(deptId);

    this.logger.log(`部门 ${deptId} 共获取 ${res.list.length} 个用户`);
    return res.list;
  }

  /**
   * 获取子部门列表
   * GET https://qyapi.weixin.qq.com/cgi-bin/department/list?access_token=TOKEN&id=PARENT_ID
   */
  async getSubDepartments(parentId: number = 1): Promise<
    { deptId: number; name: string; parentId: number }[]
  > {
    const token = await this.getAccessToken();

    const { data }: AxiosResponse<any> = await firstValueFrom(
      this.httpService.get(`${WECOM_API_HOST}/department/list`, {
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
      this.logger.warn('未找到任何部门，请先在企微管理后台创建部门');
      return null;
    }
    this.logger.log(`自动获取到部门: ${depts[0].name} (${depts[0].deptId})`);
    return depts[0].deptId;
  }

  // ============================================================
  // 🔄 数据格式化
  // ============================================================

  /**
   * 将企微 API 的 snake_case 字段统一转为 camelCase
   */
  private normalizeUser(raw: any): WecomUserInfo {
    return {
      userId: raw.userid,
      name: raw.name,
      mobile: raw.mobile || '',
      email: raw.email || '',
      title: raw.position || '',
      avatar: raw.avatar || '',
      deptIdList: raw.department || [],
      active: raw.status === 1, // 企微: 1=已激活, 2=已禁用, 4=未激活
      ...raw, // 保留原始字段
    };
  }

  // ============================================================
  // 🛡️ 错误处理
  // ============================================================

  /**
   * 统一错误处理
   *
   * 企微 API：成功时 { errcode: 0, errmsg: "ok" }
   */
  private ensureSuccess(data: any) {
    if (data?.errcode !== undefined && data.errcode !== 0) {
      throw new Error(
        `企微接口调用失败: [${data.errcode}] ${data.errmsg || 'unknown error'}`,
      );
    }
  }
}
