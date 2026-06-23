import { Controller, Get, Post, Query, Req, Res, Logger, Inject, forwardRef } from '@nestjs/common';
import { Request, Response } from 'express';
import { WecomCryptoService } from './wecom-crypto.service';
import { WecomCallbackMessage } from './wecom-callback.types';
import { StaffService } from '../employee/staff.service';

/**
 * 企业微信回调控制器
 *
 * 处理企业微信的 URL 验证和消息/事件推送。
 *
 * 企业微信回调文档：https://developer.work.weixin.qq.com/document/path/90930
 */
@Controller('wecom')
export class WecomCallbackController {
  private readonly logger = new Logger(WecomCallbackController.name);

  constructor(
    private readonly cryptoService: WecomCryptoService,
    @Inject(forwardRef(() => StaffService))
    private readonly staffService: StaffService,
  ) {}

  // ============================================================
  // GET /api/wecom/callback — URL 验证
  // ============================================================
  /**
   * 企业微信后台配置回调 URL 时会发送 GET 请求验证。
   *
   * 验证流程：
   * 1. 校验 msg_signature 签名
   * 2. 用 AES 解密 echostr
   * 3. 返回明文（text/plain）
   */
  @Get('callback')
  verifyUrl(
    @Query('msg_signature') msgSignature: string,
    @Query('timestamp') timestamp: string,
    @Query('nonce') nonce: string,
    @Query('echostr') echostr: string,
    @Res() res: Response,
  ) {
    const token = this.cryptoService.getToken();
    if (!token) {
      this.logger.error('未配置 WECOM_TOKEN，无法完成 URL 验证');
      return res.status(500).send('服务器未配置 Token');
    }

    this.logger.log(`收到 URL 验证请求: timestamp=${timestamp}, nonce=${nonce}`);

    try {
      // 1. 验证签名
      const valid = this.cryptoService.verifySignature(
        token,
        timestamp,
        nonce,
        echostr,
        msgSignature,
      );

      if (!valid) {
        this.logger.warn('URL 验证签名失败');
        return res.status(403).send('签名验证失败');
      }

      // 2. 解密 echostr
      const { message } = this.cryptoService.decrypt(echostr);

      this.logger.log('URL 验证成功');

      // 3. 返回明文
      return res.type('text/plain').send(message);
    } catch (error) {
      this.logger.error(`URL 验证异常: ${(error as Error).message}`);
      return res.status(500).send('验证失败');
    }
  }

  // ============================================================
  // POST /api/wecom/callback — 接收消息/事件推送
  // ============================================================
  /**
   * 接收企业微信推送的消息和事件。
   *
   * 处理流程：
   * 1. 从 XML 体提取 <Encrypt> 密文
   * 2. 校验 msg_signature 签名
   * 3. AES 解密得到明文 XML
   * 4. 解析消息类型和事件
   * 5. 返回 "success" 确认（5 秒内必须响应，否则企微会重试）
   */
  @Post('callback')
  async receiveMessage(
    @Query('msg_signature') msgSignature: string,
    @Query('timestamp') timestamp: string,
    @Query('nonce') nonce: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const token = this.cryptoService.getToken();
    if (!token) {
      this.logger.error('未配置 WECOM_TOKEN');
      return res.status(500).send('服务器未配置 Token');
    }

    try {
      // 1. 获取原始 XML body
      const xmlBody = await readRawBody(req);
      this.logger.debug(`收到企微推送 (${xmlBody.length} 字节)`);

      // 2. 提取 <Encrypt> 密文字段
      const encryptField = extractXmlField(xmlBody, 'Encrypt');
      if (!encryptField) {
        this.logger.warn('未找到 Encrypt 字段');
        return res.status(400).send('缺少 Encrypt 字段');
      }

      // 3. 验证签名（用密文而非明文）
      const valid = this.cryptoService.verifySignature(
        token,
        timestamp,
        nonce,
        encryptField,
        msgSignature,
      );

      if (!valid) {
        this.logger.warn('消息推送签名验证失败');
        return res.status(403).send('签名验证失败');
      }

      // 4. 解密
      const { message: plainXml } = this.cryptoService.decrypt(encryptField);

      // 5. 解析消息
      const msg = parseCallbackMessage(plainXml);
      this.logger.log(
        `企微消息: MsgType=${msg.MsgType}, Event=${msg.Event}, ChangeType=${msg.ChangeType}`,
      );

      // 6. 根据消息类型分发处理
      await this.dispatch(msg, plainXml);

      // 7. 必须回复 "success" 明文（非加密），否则企微会重试
      return res.type('text/plain').send('success');
    } catch (error) {
      // 即使处理失败也返回 success，避免企微反复重试
      this.logger.error(`消息处理异常: ${(error as Error).message}`);
      return res.type('text/plain').send('success');
    }
  }

  // ============================================================
  // 📨 消息分发
  // ============================================================

  /**
   * 根据消息类型分发到对应处理器
   */
  private async dispatch(msg: WecomCallbackMessage, rawXml: string): Promise<void> {
    switch (msg.MsgType) {
      case 'event':
        await this.handleEvent(msg, rawXml);
        break;
      case 'text':
        this.logger.log(`收到文本消息: FromUser=${msg.FromUserName}, Content=${msg.Content}`);
        break;
      default:
        this.logger.log(`收到未处理的消息类型: ${msg.MsgType}`);
    }
  }

  /**
   * 处理事件类消息
   */
  private async handleEvent(msg: WecomCallbackMessage, rawXml: string): Promise<void> {
    switch (msg.Event) {
      case 'change_contact':
        await this.handleContactChange(msg);
        break;

      // 应用 Ticket 推送（用于获取应用票据，部分功能需要）
      case 'suite_ticket':
        this.logger.log(`收到 suite_ticket: ${msg.SuiteTicket}`);
        break;

      default:
        this.logger.log(`收到未处理的事件: ${msg.Event}`);
    }
  }

  /**
   * 处理通讯录变更事件
   *
   * 事件类型：
   * - create_user  /  update_user  /  delete_user
   * - create_party /  update_party /  delete_party
   *
   * 🎯 收到变更后自动触发本地同步，保持数据实时一致
   */
  private async handleContactChange(msg: WecomCallbackMessage): Promise<void> {
    const changeType = msg.ChangeType;
    const userId = msg.UserID || '';
    const deptId = msg.Id || '';

    this.logger.log(
      `📇 通讯录变更: ${changeType} | user=${userId}, dept=${deptId}`,
    );

    try {
      switch (changeType) {
        case 'create_user':
        case 'update_user':
          // 🎯 自动同步新用户 / 变更用户
          if (userId) {
            this.logger.log(`🔄 自动同步企微用户: ${userId}`);
            const result = await this.staffService.syncFromWeCom({ userId });
            this.logger.log(
              `✅ 用户 ${userId} 同步完成: ${result.success ? '成功' : '失败 — ' + result.message}`,
            );
          }
          break;

        case 'delete_user':
          // 🎯 标记用户为已删除
          if (userId) {
            this.logger.log(`🗑 标记企微用户为已删除: ${userId}`);
            await this.staffService.markAsDeleted('wecom', userId);
          }
          break;

        case 'create_party':
        case 'update_party':
          // 🎯 部门变更 → 全量同步该部门用户
          if (deptId) {
            const deptIdNum = parseInt(deptId, 10);
            if (!isNaN(deptIdNum)) {
              this.logger.log(`🔄 部门变更，同步部门 ${deptId} 用户...`);
              const result = await this.staffService.syncFromWeCom({ deptId: deptIdNum });
              this.logger.log(
                `✅ 部门 ${deptId} 同步完成: ${result.success ? '成功' : '失败'}, 共 ${result.total} 个用户`,
              );
            }
          }
          break;

        case 'delete_party':
          this.logger.log(`部门删除: ${deptId}，无法自动处理（建议手动全量同步）`);
          break;

        default:
          this.logger.log(`未处理的通讯录变更类型: ${changeType}`);
      }
    } catch (error) {
      // 同步失败不影响企微回调的成功响应（必须返回 success）
      this.logger.error(
        `自动同步失败 (${changeType} user=${userId} dept=${deptId}): ${(error as Error).message}`,
      );
    }
  }
}

// ============================================================
// 🛠 工具函数
// ============================================================

/**
 * 读取原始请求体（XML）
 *
 * 由于 Express body-parser 不处理 XML，需要手动从流中读取。
 */
function readRawBody(req: Request): Promise<string> {
  return new Promise((resolve, reject) => {
    // 如果 body 已经是原始字符串（某些配置下）
    if (typeof req.body === 'string' && req.body.trim().startsWith('<')) {
      return resolve(req.body);
    }

    // 尝试从 rawBody 读取（如果启用了 rawBody: true）
    if ((req as any).rawBody) {
      const raw = (req as any).rawBody;
      return resolve(Buffer.isBuffer(raw) ? raw.toString('utf8') : String(raw));
    }

    // 手动从流读取
    let data = '';
    req.setEncoding('utf8');
    req.on('data', (chunk: string) => {
      data += chunk;
    });
    req.on('end', () => resolve(data));
    req.on('error', (err) => reject(err));
  });
}

/**
 * 简单 XML 字段提取（避免引入 xml2js 依赖）
 *
 * 支持 CDATA 和纯文本两种格式：
 *   <Field><![CDATA[value]]></Field>
 *   <Field>value</Field>
 */
function extractXmlField(xml: string, fieldName: string): string | null {
  // 先匹配 CDATA
  const cdataRegex = new RegExp(
    `<${fieldName}><!\\[CDATA\\[([\\s\\S]*?)\\]\\]></${fieldName}>`,
    'i',
  );
  const cdataMatch = xml.match(cdataRegex);
  if (cdataMatch) return cdataMatch[1];

  // 再匹配纯文本
  const textRegex = new RegExp(
    `<${fieldName}>([^<]*)</${fieldName}>`,
    'i',
  );
  const textMatch = xml.match(textRegex);
  return textMatch ? textMatch[1] : null;
}

/**
 * 将解密后的明文 XML 解析为结构化消息对象
 */
function parseCallbackMessage(xml: string): WecomCallbackMessage {
  const extract = (name: string) => extractXmlField(xml, name) || '';
  return {
    ToUserName: extract('ToUserName'),
    FromUserName: extract('FromUserName'),
    CreateTime: extract('CreateTime'),
    MsgType: extract('MsgType'),
    Event: extract('Event'),
    ChangeType: extract('ChangeType'),
    UserID: extract('UserID'),
    Id: extract('Id'),
    NewUserID: extract('NewUserID'),
    Content: extract('Content'),
  };
}
