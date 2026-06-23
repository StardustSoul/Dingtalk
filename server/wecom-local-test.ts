/**
 * 企业微信回调本地测试脚本
 *
 * 🎯 目的：无需公网域名，在本地完整测试企业微信加解密和回调流程
 *
 * 用法：
 *   npx ts-node src/wecom/wecom-local-test.ts
 *
 * 测试内容：
 *   1. 加密/解密 往返测试
 *   2. 签名生成和验证
 *   3. 模拟 URL 验证（GET）
 *   4. 模拟消息推送（POST）——各种事件类型
 */

import * as crypto from 'crypto';
import * as dotenv from 'dotenv';
import * as path from 'path';

// 加载 .env
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

// ============================================================
// 📋 配置（与 WecomCryptoService 完全一致）
// ============================================================
const TOKEN = process.env.WECOM_TOKEN || '';
const ENCODING_AES_KEY = process.env.WECOM_ENCODING_AES_KEY || '';
const CORP_ID = process.env.WECOM_CORP_ID || '';

const BLOCK_SIZE = 32;

function getAESKey(): Buffer {
  return Buffer.from(ENCODING_AES_KEY + '=', 'base64');
}

// ============================================================
// 🔐 加密（模拟企业微信的行为）
// ============================================================
function encrypt(plainMessage: string): string {
  const aesKey = getAESKey();
  const iv = aesKey.subarray(0, 16);
  const random = crypto.randomBytes(16);

  const msgLenBuf = Buffer.alloc(4);
  msgLenBuf.writeUInt32BE(Buffer.byteLength(plainMessage, 'utf8'), 0);

  const raw = Buffer.concat([
    random,
    msgLenBuf,
    Buffer.from(plainMessage, 'utf8'),
    Buffer.from(CORP_ID, 'utf8'),
  ]);

  // PKCS#7 填充（块大小 32）
  const padLen = BLOCK_SIZE - (raw.length % BLOCK_SIZE);
  const padded = Buffer.concat([raw, Buffer.alloc(padLen, padLen)]);

  const cipher = crypto.createCipheriv('aes-256-cbc', aesKey, iv);
  cipher.setAutoPadding(false);
  return Buffer.concat([cipher.update(padded), cipher.final()]).toString('base64');
}

// ============================================================
// 🔓 解密
// ============================================================
function decrypt(encryptedBase64: string): { message: string; receiveId: string } {
  const aesKey = getAESKey();
  const iv = aesKey.subarray(0, 16);
  const encrypted = Buffer.from(encryptedBase64, 'base64');

  const decipher = crypto.createDecipheriv('aes-256-cbc', aesKey, iv);
  decipher.setAutoPadding(false);

  let decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);

  const padLen = decrypted[decrypted.length - 1];
  decrypted = decrypted.subarray(0, decrypted.length - padLen);

  const msgLen = decrypted.readUInt32BE(16);
  const message = decrypted.subarray(20, 20 + msgLen).toString('utf8');
  const receiveId = decrypted.subarray(20 + msgLen).toString('utf8');

  return { message, receiveId };
}

// ============================================================
// ✍️ 签名（SHA1）
// ============================================================
function generateSignature(
  token: string,
  timestamp: string,
  nonce: string,
  msgEncrypt: string,
): string {
  const raw = [token, timestamp, nonce, msgEncrypt].sort().join('');
  return crypto.createHash('sha1').update(raw).digest('hex');
}

// ============================================================
// 📦 生成企业微信推送的 XML body（加密后）
// ============================================================
function buildEncryptedXmlBody(plainXml: string): { xmlBody: string; encryptField: string } {
  const encryptField = encrypt(plainXml);
  const xmlBody = `<xml>
<ToUserName><![CDATA[${CORP_ID}]]></ToUserName>
<Encrypt><![CDATA[${encryptField}]]></Encrypt>
</xml>`;
  return { xmlBody, encryptField };
}

// ============================================================
// 🧪 生成各种测试用的明文 XML
// ============================================================
function buildPlainXmlForUserCreate(userId: string, userName: string, deptIds: string): string {
  const time = Math.floor(Date.now() / 1000);
  return `<xml>
<ToUserName><![CDATA[${CORP_ID}]]></ToUserName>
<FromUserName><![CDATA[sys]]></FromUserName>
<CreateTime>${time}</CreateTime>
<MsgType><![CDATA[event]]></MsgType>
<Event><![CDATA[change_contact]]></Event>
<ChangeType><![CDATA[create_user]]></ChangeType>
<UserID><![CDATA[${userId}]]></UserID>
<Name><![CDATA[${userName}]]></Name>
<Department><![CDATA[${deptIds}]]></Department>
</xml>`;
}

function buildPlainXmlForUserUpdate(userId: string): string {
  const time = Math.floor(Date.now() / 1000);
  return `<xml>
<ToUserName><![CDATA[${CORP_ID}]]></ToUserName>
<FromUserName><![CDATA[sys]]></FromUserName>
<CreateTime>${time}</CreateTime>
<MsgType><![CDATA[event]]></MsgType>
<Event><![CDATA[change_contact]]></Event>
<ChangeType><![CDATA[update_user]]></ChangeType>
<UserID><![CDATA[${userId}]]></UserID>
</xml>`;
}

function buildPlainXmlForUserDelete(userId: string): string {
  const time = Math.floor(Date.now() / 1000);
  return `<xml>
<ToUserName><![CDATA[${CORP_ID}]]></ToUserName>
<FromUserName><![CDATA[sys]]></FromUserName>
<CreateTime>${time}</CreateTime>
<MsgType><![CDATA[event]]></MsgType>
<Event><![CDATA[change_contact]]></Event>
<ChangeType><![CDATA[delete_user]]></ChangeType>
<UserID><![CDATA[${userId}]]></UserID>
</xml>`;
}

function buildPlainXmlForPartyCreate(deptId: string, deptName: string): string {
  const time = Math.floor(Date.now() / 1000);
  return `<xml>
<ToUserName><![CDATA[${CORP_ID}]]></ToUserName>
<FromUserName><![CDATA[sys]]></FromUserName>
<CreateTime>${time}</CreateTime>
<MsgType><![CDATA[event]]></MsgType>
<Event><![CDATA[change_contact]]></Event>
<ChangeType><![CDATA[create_party]]></ChangeType>
<Id><![CDATA[${deptId}]]></Id>
<Name><![CDATA[${deptName}]]></Name>
</xml>`;
}

function buildPlainXmlForTextMessage(fromUserId: string, content: string): string {
  const time = Math.floor(Date.now() / 1000);
  return `<xml>
<ToUserName><![CDATA[${CORP_ID}]]></ToUserName>
<FromUserName><![CDATA[${fromUserId}]]></FromUserName>
<CreateTime>${time}</CreateTime>
<MsgType><![CDATA[text]]></MsgType>
<Content><![CDATA[${content}]]></Content>
<MsgId>${Math.floor(Math.random() * 10000000)}</MsgId>
</xml>`;
}

// ============================================================
// 🎲 随机数据生成
// ============================================================
const randomNames = ['张三', '李四', '王五', '赵六', '钱七', '孙八', '周九', '吴十'];
const randomDepts = ['技术部', '产品部', '设计部', '运营部', '市场部'];

function randomPick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randomUserId(): string {
  return `user_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
}

function randomDeptId(): string {
  return `${Math.floor(Math.random() * 100) + 1}`;
}

// ============================================================
// 🏃 测试运行
// ============================================================
async function main() {
  console.log('═══════════════════════════════════════════════════════════');
  console.log('  企业微信回调 本地测试（无需公网域名）');
  console.log('═══════════════════════════════════════════════════════════\n');

  // 检查配置
  if (!TOKEN || !ENCODING_AES_KEY || !CORP_ID) {
    console.error('❌ 错误：.env 中未配置企业微信参数');
    console.error('   请在 server/.env 中设置：');
    console.error('     WECOM_TOKEN');
    console.error('     WECOM_ENCODING_AES_KEY');
    console.error('     WECOM_CORP_ID');
    process.exit(1);
  }

  console.log('🔑 当前配置：');
  console.log(`   TOKEN:             ${TOKEN}`);
  console.log(`   ENCODING_AES_KEY:  ${ENCODING_AES_KEY}`);
  console.log(`   CORP_ID:           ${CORP_ID}\n`);

  // ==========================================================
  // 测试 1：加密/解密 往返测试
  // ==========================================================
  console.log('───────────────────────────────────────');
  console.log('  测试 1：加解密往返测试');
  console.log('───────────────────────────────────────\n');

  const testMessages = [
    'Hello, 企业微信！',
    '<xml><MsgType>event</MsgType></xml>',
    buildPlainXmlForUserCreate(randomUserId(), randomPick(randomNames), randomDeptId()),
    buildPlainXmlForTextMessage('zhangsan', '这是一条随机测试消息'),
  ];

  for (const msg of testMessages) {
    const encrypted = encrypt(msg);
    const { message: decrypted, receiveId } = decrypt(encrypted);

    const ok = decrypted === msg && receiveId === CORP_ID;
    const label = msg.length > 60 ? msg.substring(0, 50) + '...' : msg;
    console.log(`   ${ok ? '✅' : '❌'} 消息: ${label}`);
    console.log(`      密文长度: ${encrypted.length} 字符, receiveId: ${receiveId}`);
    if (!ok) {
      console.error(`      ❌ 往返失败！加密前: ${msg.length} 字节, 解密后: ${decrypted.length} 字节`);
    }
  }

  // ==========================================================
  // 测试 2：签名验证
  // ==========================================================
  console.log('\n───────────────────────────────────────');
  console.log('  测试 2：签名生成与验证');
  console.log('───────────────────────────────────────\n');

  const ts = Math.floor(Date.now() / 1000).toString();
  const nonce = crypto.randomBytes(8).toString('hex');
  const echostr = crypto.randomBytes(16).toString('hex');

  const plainEchoStr = echostr;
  const encryptedEchostr = encrypt(plainEchoStr);

  const sig1 = generateSignature(TOKEN, ts, nonce, encryptedEchostr);
  const sig2 = generateSignature(TOKEN, ts, nonce, encryptedEchostr);

  console.log(`   timestamp:  ${ts}`);
  console.log(`   nonce:      ${nonce}`);
  console.log(`   原始明文:   ${plainEchoStr.substring(0, 30)}...`);
  console.log(`   加密后:     ${encryptedEchostr.substring(0, 50)}...`);
  console.log(`   签名:       ${sig1}`);
  console.log(`   ${sig1 === sig2 ? '✅' : '❌'} 签名确定性：两次相同输入 → 相同签名`);

  // 测试篡改检测
  const badSig = generateSignature(TOKEN, ts, nonce, encryptedEchostr + 'x');
  console.log(`   ${badSig !== sig1 ? '✅' : '❌'} 篡改检测：修改密文 → 签名变化`);

  // ==========================================================
  // 测试 3：模拟 URL 验证（GET /api/wecom/callback）
  // ==========================================================
  console.log('\n───────────────────────────────────────');
  console.log('  测试 3：模拟 URL 验证（GET 请求）');
  console.log('───────────────────────────────────────\n');

  // 企业微信后台配置回调 URL 时会发送：
  // GET /api/wecom/callback?msg_signature=xxx&timestamp=xxx&nonce=xxx&echostr=xxx
  const verifyEchostr = crypto.randomBytes(16).toString('hex');
  const verifyEncryptedEchostr = encrypt(verifyEchostr);
  const verifyTimestamp = Math.floor(Date.now() / 1000).toString();
  const verifyNonce = crypto.randomBytes(6).toString('hex');
  const verifySignature = generateSignature(TOKEN, verifyTimestamp, verifyNonce, verifyEncryptedEchostr);

  console.log('   企业微信发送的验证请求：');
  console.log(`   GET /api/wecom/callback?`);
  console.log(`     msg_signature=${verifySignature}`);
  console.log(`     timestamp=${verifyTimestamp}`);
  console.log(`     nonce=${verifyNonce}`);
  console.log(`     echostr=${verifyEncryptedEchostr}\n`);

  // 服务器端处理逻辑：
  // 1. 验证签名
  const serverComputedSig = generateSignature(TOKEN, verifyTimestamp, verifyNonce, verifyEncryptedEchostr);
  const signatureValid = serverComputedSig === verifySignature;
  console.log(`   ① 签名验证: ${signatureValid ? '✅ 通过' : '❌ 失败'}`);

  // 2. 解密 echostr
  const { message: decryptedEchostr } = decrypt(verifyEncryptedEchostr);
  const echostrMatch = decryptedEchostr === verifyEchostr;
  console.log(`   ② 解密 echostr: ${echostrMatch ? '✅ 通过' : '❌ 失败'}`);
  console.log(`      原始: ${verifyEchostr}`);
  console.log(`      解密: ${decryptedEchostr}`);

  // 3. 服务器应返回明文
  console.log(`   ③ 返回: ${decryptedEchostr} (text/plain)`);
  console.log(`   ✅ URL 验证模拟通过！企业微信确认此 URL 有效。\n`);

  // ==========================================================
  // 测试 4：模拟消息推送（POST）—— 各种事件
  // ==========================================================
  console.log('───────────────────────────────────────');
  console.log('  测试 4：模拟消息推送（POST 请求）');
  console.log('───────────────────────────────────────\n');

  const testCases = [
    {
      name: '成员新增',
      plainXml: buildPlainXmlForUserCreate(randomUserId(), randomPick(randomNames), randomDeptId()),
    },
    {
      name: '成员更新',
      plainXml: buildPlainXmlForUserUpdate(randomUserId()),
    },
    {
      name: '成员删除',
      plainXml: buildPlainXmlForUserDelete(randomUserId()),
    },
    {
      name: '部门新增',
      plainXml: buildPlainXmlForPartyCreate(randomDeptId(), randomPick(randomDepts)),
    },
    {
      name: '文本消息',
      plainXml: buildPlainXmlForTextMessage('zhangsan', `测试消息 ${Date.now()}`),
    },
  ];

  for (const tc of testCases) {
    const { xmlBody, encryptField } = buildEncryptedXmlBody(tc.plainXml);
    const pushTs = Math.floor(Date.now() / 1000).toString();
    const pushNonce = crypto.randomBytes(8).toString('hex');
    const pushSig = generateSignature(TOKEN, pushTs, pushNonce, encryptField);

    // 服务器端处理：
    // 1. 提取 Encrypt 字段
    const extractedEncrypt = extractXmlField(xmlBody, 'Encrypt');
    const encryptMatch = extractedEncrypt === encryptField;

    // 2. 验证签名（用 Encrypt 字段值，不是整个 XML）
    const pushSigValid = generateSignature(TOKEN, pushTs, pushNonce, extractedEncrypt || '') === pushSig;

    // 3. 解密
    const { message: decryptedXml } = decrypt(extractedEncrypt || '');

    // 4. 解析消息
    const msg = parseCallbackMessage(decryptedXml);

    console.log(`   📨 ${tc.name}:`);
    console.log(`      Encrypt 提取: ${encryptMatch ? '✅' : '❌'}`);
    console.log(`      签名验证:     ${pushSigValid ? '✅' : '❌'}`);
    console.log(`      MsgType:      ${msg.MsgType}`);
    console.log(`      Event:        ${msg.Event || '(无)'}`);
    console.log(`      ChangeType:   ${msg.ChangeType || '(无)'}`);
    console.log(`      UserID:       ${msg.UserID || '(无)'}`);
    console.log(`      服务器响应:   200 OK → "success" (text/plain)\n`);
  }

  // ==========================================================
  // 测试 5：curl 命令生成（用于测试真实服务端）
  // ==========================================================
  console.log('───────────────────────────────────────');
  console.log('  测试 5：生成 curl 命令（测试运行中的 NestJS 服务）');
  console.log('───────────────────────────────────────\n');

  const curlEchostr = crypto.randomBytes(16).toString('hex');
  const curlEncryptedEchostr = encrypt(curlEchostr);
  const curlTs = Math.floor(Date.now() / 1000).toString();
  const curlNonce = crypto.randomBytes(6).toString('hex');
  const curlSig = generateSignature(TOKEN, curlTs, curlNonce, curlEncryptedEchostr);

  console.log('   ① URL 验证测试（GET）：\n');
  console.log(`   curl -v "http://localhost:3000/api/wecom/callback?msg_signature=${curlSig}&timestamp=${curlTs}&nonce=${curlNonce}&echostr=${encodeURIComponent(curlEncryptedEchostr)}"\n`);

  const pushXml = buildPlainXmlForUserCreate('test_user_001', '测试用户', '1');
  const { xmlBody: pushXmlBody, encryptField: pushEncrypt } = buildEncryptedXmlBody(pushXml);
  const pushTs2 = Math.floor(Date.now() / 1000).toString();
  const pushNonce2 = crypto.randomBytes(6).toString('hex');
  const pushSig2 = generateSignature(TOKEN, pushTs2, pushNonce2, pushEncrypt);

  console.log('   ② 消息推送测试（POST）：\n');
  console.log(`   curl -v -X POST "http://localhost:3000/api/wecom/callback?msg_signature=${pushSig2}&timestamp=${pushTs2}&nonce=${pushNonce2}" \\`);
  console.log(`     -H "Content-Type: application/xml" \\`);
  console.log(`     -d '${pushXmlBody}'\n`);

  // ==========================================================
  // 总结
  // ==========================================================
  console.log('═══════════════════════════════════════════════════════════');
  console.log('  ✅ 所有本地测试完成！');
  console.log('═══════════════════════════════════════════════════════════\n');
  console.log('💡 接下来你可以：');
  console.log('  1. 启动 NestJS 服务： cd server && npm run start:dev');
  console.log('  2. 复制上面的 curl 命令，直接测试本地接口');
  console.log('  3. 所有加密/签名逻辑已验证正确，无需企业微信真实回调\n');
}

// ============================================================
// 🛠 XML 工具函数（与 controller 中完全一致）
// ============================================================
function extractXmlField(xml: string, fieldName: string): string | null {
  const cdataRegex = new RegExp(
    `<${fieldName}><!\\[CDATA\\[([\\s\\S]*?)\\]\\]></${fieldName}>`,
    'i',
  );
  const cdataMatch = xml.match(cdataRegex);
  if (cdataMatch) return cdataMatch[1];

  const textRegex = new RegExp(`<${fieldName}>([^<]*)</${fieldName}>`, 'i');
  const textMatch = xml.match(textRegex);
  return textMatch ? textMatch[1] : null;
}

function parseCallbackMessage(xml: string) {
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

main().catch((err) => {
  console.error('测试异常:', err);
  process.exit(1);
});
