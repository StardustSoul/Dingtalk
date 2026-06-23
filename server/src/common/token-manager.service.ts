import { Injectable } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';

interface TokenCache {
  token: string;
  expiresAt: number; // 过期时间戳（毫秒）
}

@Injectable()
export class TokenManagerService {
  private cache = new Map<string, TokenCache>();

  constructor(private readonly httpService: HttpService) {}

  /**
   * 获取钉钉 access_token（带内存缓存 + 惰性刷新）
   * @param appKey 钉钉应用 AppKey
   * @param appSecret 钉钉应用 AppSecret
   */
  async getDingTalkToken(
    appKey: string,
    appSecret: string,
  ): Promise<string> {
    const cacheKey = `dingtalk:${appKey}`;
    const cached = this.cache.get(cacheKey);

    if (
      cached &&
      Date.now() < cached.expiresAt - 5 * 60 * 1000
    ) {
      return cached.token;
    }

    const { data } = await firstValueFrom(
      this.httpService.post(
        'https://api.dingtalk.com/v1.0/oauth2/accessToken',
        {
          appKey,
          appSecret,
        },
      ),
    );

    this.cache.set(cacheKey, {
      token: data.accessToken,
      expiresAt: Date.now() + data.expireIn * 1000,
    });

    return data.accessToken;
  }

  /**
   * 获取企业微信 access_token（带内存缓存 + 惰性刷新）
   * @param corpId 企业微信 Corp ID
   * @param corpSecret 企业微信 Corp Secret
   */
  async getWeComToken(
    corpId: string,
    corpSecret: string,
  ): Promise<string> {
    const cacheKey = `wecom:${corpId}`;
    const cached = this.cache.get(cacheKey);

    // 提前 5 分钟刷新，与钉钉逻辑一致
    if (
      cached &&
      Date.now() < cached.expiresAt - 5 * 60 * 1000
    ) {
      return cached.token;
    }

    const { data } = await firstValueFrom(
      this.httpService.get(
        'https://qyapi.weixin.qq.com/cgi-bin/gettoken',
        {
          params: {
            corpid: corpId,
            corpsecret: corpSecret,
          },
        },
      ),
    );

    if (data.errcode !== 0) {
      throw new Error(
        `企业微信获取 token 失败: [${data.errcode}] ${data.errmsg || '未知错误'}`,
      );
    }

    // 企微 API 返回 snake_case 字段
    this.cache.set(cacheKey, {
      token: data.access_token,
      expiresAt: Date.now() + data.expires_in * 1000,
    });

    return data.access_token;
  }
}
