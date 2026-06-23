import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';

/**
 * 企业微信消息加解密服务（WXBizMsgCrypt）
 *
 * 算法说明：
 * - 签名：SHA1(sort([token, timestamp, nonce, msgEncrypt]))
 * - 加密：AES-256-CBC + PKCS#7（块大小 32 字节），IV = AESKey 前 16 字节
 * - 明文格式：random(16B) + msg_len(4B, 网络序) + msg + receiveid
 *
 * 参考：https://developer.work.weixin.qq.com/document/path/90968
 */
@Injectable()
export class WecomCryptoService {
  private readonly logger = new Logger(WecomCryptoService.name);

  /** PKCS#7 块大小（企业微信使用 32 而非标准 AES 的 16） */
  private readonly BLOCK_SIZE = 32;

  constructor(private readonly configService: ConfigService) {}

  // ============================================================
  // 🔑 配置读取
  // ============================================================

  /** 回调 Token（在企业微信后台设置） */
  getToken(): string {
    return this.configService.get<string>('WECOM_TOKEN') || '';
  }

  /** EncodingAESKey（43 字符，企业微信后台生成） */
  getEncodingAESKey(): string {
    return this.configService.get<string>('WECOM_ENCODING_AES_KEY') || '';
  }

  /** Corp ID（用于解密后校验） */
  getCorpId(): string {
    return this.configService.get<string>('WECOM_CORP_ID') || '';
  }

  /**
   * 将 43 字符的 EncodingAESKey 解码为 32 字节 AES-256 密钥
   */
  getAESKey(): Buffer {
    const key = this.getEncodingAESKey();
    if (!key) {
      throw new Error('未配置 WECOM_ENCODING_AES_KEY');
    }
    // 企微的 EncodingAESKey 是去掉最后一位 "=" 的标准 Base64
    const buf = Buffer.from(key + '=', 'base64');
    if (buf.length !== 32) {
      throw new Error(`AESKey 长度异常: 期望 32 字节，实际 ${buf.length} 字节`);
    }
    return buf;
  }

  // ============================================================
  // 🔐 签名验证
  // ============================================================

  /**
   * 验证 msg_signature
   *
   * 签名算法：SHA1( sort([token, timestamp, nonce, msgEncrypt]).join('') )
   *
   * @param token       回调 Token
   * @param timestamp   时间戳
   * @param nonce       随机数
   * @param msgEncrypt  密文（URL 验证时为 echostr，消息推送时为 Encrypt 字段值）
   * @param msgSignature 企微传入的签名
   */
  verifySignature(
    token: string,
    timestamp: string,
    nonce: string,
    msgEncrypt: string,
    msgSignature: string,
  ): boolean {
    const arr = [token, timestamp, nonce, msgEncrypt].sort();
    const raw = arr.join('');
    const computed = crypto.createHash('sha1').update(raw).digest('hex');
    return computed === msgSignature;
  }

  // ============================================================
  // 🔓 AES 解密
  // ============================================================

  /**
   * 解密企微推送的密文
   *
   * @param encryptedBase64  Base64 编码的密文
   * @returns 解密后的明文消息（XML 字符串）和接收方 CorpId
   */
  decrypt(encryptedBase64: string): { message: string; receiveId: string } {
    const aesKey = this.getAESKey();
    // AES-256-CBC，IV 使用密钥前 16 字节
    const iv = aesKey.subarray(0, 16);
    const encrypted = Buffer.from(encryptedBase64, 'base64');

    const decipher = crypto.createDecipheriv('aes-256-cbc', aesKey, iv);
    // 禁用 Node.js 内置 PKCS#7（块大小=16），我们自己处理块大小=32
    decipher.setAutoPadding(false);

    let decrypted = Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]);

    // 移除 32 字节块 PKCS#7 填充
    const padLen = decrypted[decrypted.length - 1];
    if (padLen < 1 || padLen > this.BLOCK_SIZE) {
      throw new Error(`PKCS#7 填充值异常: ${padLen}`);
    }
    // 校验填充（可选但推荐）
    for (let i = decrypted.length - padLen; i < decrypted.length; i++) {
      if (decrypted[i] !== padLen) {
        throw new Error('PKCS#7 填充校验失败');
      }
    }
    decrypted = decrypted.subarray(0, decrypted.length - padLen);

    // 解析明文结构：random(16) + msg_len(4, BE) + msg + receiveid
    if (decrypted.length < 20) {
      throw new Error(`解密后数据过短: ${decrypted.length} 字节`);
    }

    const msgLen = decrypted.readUInt32BE(16);
    const message = decrypted.subarray(20, 20 + msgLen).toString('utf8');
    const receiveId = decrypted.subarray(20 + msgLen).toString('utf8');

    // 校验 receiveId 是否匹配 CorpId
    const expectedCorpId = this.getCorpId();
    if (expectedCorpId && receiveId !== expectedCorpId) {
      this.logger.warn(`receiveId 不匹配: 期望 ${expectedCorpId}，实际 ${receiveId}`);
    }

    return { message, receiveId };
  }

  // ============================================================
  // 🔒 AES 加密（用于被动回复，当前暂不需要）
  // ============================================================

  /**
   * 加密回复消息
   *
   * @param plainMessage 明文 XML 消息
   * @returns Base64 编码的密文
   */
  encrypt(plainMessage: string): string {
    const aesKey = this.getAESKey();
    const iv = aesKey.subarray(0, 16);
    const corpId = this.getCorpId();

    // 16 字节随机数
    const random = crypto.randomBytes(16);

    // 消息长度（4 字节，网络字节序）
    const msgLenBuf = Buffer.alloc(4);
    msgLenBuf.writeUInt32BE(Buffer.byteLength(plainMessage, 'utf8'), 0);

    // 拼接：random + msg_len + msg + corpId
    const raw = Buffer.concat([
      random,
      msgLenBuf,
      Buffer.from(plainMessage, 'utf8'),
      Buffer.from(corpId, 'utf8'),
    ]);

    // PKCS#7 填充至 32 字节倍数
    const padLen = this.BLOCK_SIZE - (raw.length % this.BLOCK_SIZE);
    const padBuf = Buffer.alloc(padLen, padLen);
    const padded = Buffer.concat([raw, padBuf]);

    // AES-256-CBC 加密
    const cipher = crypto.createCipheriv('aes-256-cbc', aesKey, iv);
    cipher.setAutoPadding(false);

    const encrypted = Buffer.concat([
      cipher.update(padded),
      cipher.final(),
    ]);

    return encrypted.toString('base64');
  }
}
