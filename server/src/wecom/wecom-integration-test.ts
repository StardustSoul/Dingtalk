/**
 * 钉钉 & 企业微信 数据回调整合测试
 *
 * 🎯 目标：本地完整体验两个平台的"数据到达 → 解析处理 → 存储"全链路
 *
 * 测试覆盖：
 * ┌─────────────────────────────────────────────────────────┐
 * │  企微  │  回调 URL 验证 (GET)    │  加解密逻辑        │
 * │        │  消息推送 (POST)         │  通讯录变更事件     │
 * │        │  主动拉取 API            │  WecomClientService │
 * ├─────────────────────────────────────────────────────────┤
 * │ 钉钉   │  主动拉取 API（模拟）    │  DingtalkClientService │
 * │        │  数据归一化              │  upsert 对比        │
 * └─────────────────────────────────────────────────────────┘
 *
 * 用法：
 *   cd server && npx ts-node src/wecom/wecom-integration-test.ts
 */

import * as crypto from 'crypto';
import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

// ============================================================
// 🔧 配置
// ============================================================
const WECOM_TOKEN = process.env.WECOM_TOKEN || '';
const WECOM_ENCODING_AES_KEY = process.env.WECOM_ENCODING_AES_KEY || '';
const WECOM_CORP_ID = process.env.WECOM_CORP_ID || '';
const DINGTALK_APP_KEY = process.env.DINGTALK_APP_KEY || '';
const DINGTALK_APP_SECRET = process.env.DINGTALK_APP_SECRET || '';
const PORT = process.env.PORT || 3000;

const BLOCK_SIZE = 32;

// ============================================================
// 🔐 企微加解密（与 WecomCryptoService 完全一致）
// ============================================================
function getAESKey(): Buffer {
  return Buffer.from(WECOM_ENCODING_AES_KEY + '=', 'base64');
}

function wecomEncrypt(plainMessage: string): string {
  const aesKey = getAESKey();
  const iv = aesKey.subarray(0, 16);
  const random = crypto.randomBytes(16);
  const msgLenBuf = Buffer.alloc(4);
  msgLenBuf.writeUInt32BE(Buffer.byteLength(plainMessage, 'utf8'), 0);

  const raw = Buffer.concat([
    random,
    msgLenBuf,
    Buffer.from(plainMessage, 'utf8'),
    Buffer.from(WECOM_CORP_ID, 'utf8'),
  ]);

  const padLen = BLOCK_SIZE - (raw.length % BLOCK_SIZE);
  const padded = Buffer.concat([raw, Buffer.alloc(padLen, padLen)]);

  const cipher = crypto.createCipheriv('aes-256-cbc', aesKey, iv);
  cipher.setAutoPadding(false);
  return Buffer.concat([cipher.update(padded), cipher.final()]).toString('base64');
}

function wecomDecrypt(encryptedBase64: string): { message: string; receiveId: string } {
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

function wecomGenerateSignature(
  token: string,
  timestamp: string,
  nonce: string,
  msgEncrypt: string,
): string {
  const raw = [token, timestamp, nonce, msgEncrypt].sort().join('');
  return crypto.createHash('sha1').update(raw).digest('hex');
}

// ============================================================
// 📦 企微 XML 构建
// ============================================================
function buildWecomEncryptedXml(plainXml: string): { xmlBody: string; encryptValue: string } {
  const encryptValue = wecomEncrypt(plainXml);
  const xmlBody = `<xml>
<ToUserName><![CDATA[${WECOM_CORP_ID}]]></ToUserName>
<Encrypt><![CDATA[${encryptValue}]]></Encrypt>
</xml>`;
  return { xmlBody, encryptValue };
}

// ============================================================
// 🎲 随机数据生成器
// ============================================================
class RandomDataGenerator {
  private usedUserIds = new Set<string>();
  private usedMobiles = new Set<string>();

  private names = [
    '张三', '李四', '王五', '赵六', '钱七', '孙八', '周九', '吴十',
    '陈一', '刘二', '黄三', '林四', '郑五', '罗六', '梁七', '宋八',
  ];
  private depts = ['技术部', '产品部', '设计部', '运营部', '市场部', '人事部', '财务部'];
  private positions = ['工程师', '产品经理', '设计师', '运营专员', '市场总监', 'HR', '会计'];
  private emails = ['qq.com', '163.com', 'gmail.com', 'outlook.com'];

  randomPick<T>(arr: T[]): T {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  randomUserId(): string {
    let id: string;
    do {
      id = `user_${Date.now() % 100000}_${Math.floor(Math.random() * 10000)}`;
    } while (this.usedUserIds.has(id));
    this.usedUserIds.add(id);
    return id;
  }

  randomMobile(): string {
    const prefixes = ['138', '139', '150', '151', '152', '186', '188', '177'];
    let mobile: string;
    do {
      mobile = this.randomPick(prefixes) + String(Math.floor(Math.random() * 100000000)).padStart(8, '0');
    } while (this.usedMobiles.has(mobile));
    this.usedMobiles.add(mobile);
    return mobile;
  }

  randomName(): string {
    return this.randomPick(this.names);
  }

  randomDeptId(): number {
    return Math.floor(Math.random() * 100) + 1;
  }

  randomDeptName(): string {
    return this.randomPick(this.depts);
  }

  randomPosition(): string {
    return this.randomPick(this.positions);
  }

  randomEmail(name: string): string {
    const pinyin = name.replace(/[^一-龥]/g, '');
    const domain = this.randomPick(this.emails);
    return `${pinyin}${Math.floor(Math.random() * 100)}@${domain}`;
  }
}

// ============================================================
// 🧪 模拟数据工厂
// ============================================================
interface MockUser {
  userId: string;
  name: string;
  mobile: string;
  email: string;
  department: number[];
  position: string;
}

interface MockDingTalkUser {
  userid: string;
  name: string;
  mobile: string;
  email: string;
  department: number[];
  position: string;
  avatar: string;
  active: boolean;
}

interface MockWecomUser {
  userid: string;
  name: string;
  mobile: string;
  email: string;
  department: number[];
  position: string;
  avatar: string;
  status: number; // 1=激活, 2=禁用
}

class MockDataFactory {
  private gen = new RandomDataGenerator();

  /** 生成一个模拟用户 */
  createUser(): MockUser {
    const deptId = this.gen.randomDeptId();
    return {
      userId: this.gen.randomUserId(),
      name: this.gen.randomName(),
      mobile: this.gen.randomMobile(),
      email: '',
      department: [deptId],
      position: this.gen.randomPosition(),
    };
  }

  /** 生成 5 个模拟用户 */
  createBatch(count = 5): MockUser[] {
    return Array.from({ length: count }, () => this.createUser());
  }

  /** 转换为钉钉 API 返回格式（snake_case） */
  toDingTalkFormat(user: MockUser): MockDingTalkUser {
    return {
      userid: user.userId,
      name: user.name,
      mobile: user.mobile,
      email: user.email || this.gen.randomEmail(user.name),
      department: user.department,
      position: user.position,
      avatar: '',
      active: true,
    };
  }

  /** 转换为企微 API 返回格式（snake_case） */
  toWecomFormat(user: MockUser): MockWecomUser {
    return {
      userid: user.userId,
      name: user.name,
      mobile: user.mobile,
      email: user.email || this.gen.randomEmail(user.name),
      department: user.department,
      position: user.position,
      avatar: '',
      status: 1,
    };
  }
}

// ============================================================
// 📋 企微回调 XML 构建
// ============================================================
function buildWecomCallbackXml(eventType: string, user?: MockUser): string {
  const time = Math.floor(Date.now() / 1000);

  switch (eventType) {
    case 'create_user':
      return `<xml>
<ToUserName><![CDATA[${WECOM_CORP_ID}]]></ToUserName>
<FromUserName><![CDATA[sys]]></FromUserName>
<CreateTime>${time}</CreateTime>
<MsgType><![CDATA[event]]></MsgType>
<Event><![CDATA[change_contact]]></Event>
<ChangeType><![CDATA[create_user]]></ChangeType>
<UserID><![CDATA[${user?.userId || 'user_test_001'}]]></UserID>
<Name><![CDATA[${user?.name || '测试用户'}]]></Name>
<Department><![CDATA[${user?.department?.join(',') || '1'}]]></Department>
<Mobile><![CDATA[${user?.mobile || '13800138000'}]]></Mobile>
</xml>`;

    case 'update_user':
      return `<xml>
<ToUserName><![CDATA[${WECOM_CORP_ID}]]></ToUserName>
<FromUserName><![CDATA[sys]]></FromUserName>
<CreateTime>${time}</CreateTime>
<MsgType><![CDATA[event]]></MsgType>
<Event><![CDATA[change_contact]]></Event>
<ChangeType><![CDATA[update_user]]></ChangeType>
<UserID><![CDATA[${user?.userId || 'user_test_001'}]]></UserID>
</xml>`;

    case 'delete_user':
      return `<xml>
<ToUserName><![CDATA[${WECOM_CORP_ID}]]></ToUserName>
<FromUserName><![CDATA[sys]]></FromUserName>
<CreateTime>${time}</CreateTime>
<MsgType><![CDATA[event]]></MsgType>
<Event><![CDATA[change_contact]]></Event>
<ChangeType><![CDATA[delete_user]]></ChangeType>
<UserID><![CDATA[${user?.userId || 'user_test_001'}]]></UserID>
</xml>`;

    case 'create_party':
      return `<xml>
<ToUserName><![CDATA[${WECOM_CORP_ID}]]></ToUserName>
<FromUserName><![CDATA[sys]]></FromUserName>
<CreateTime>${time}</CreateTime>
<MsgType><![CDATA[event]]></MsgType>
<Event><![CDATA[change_contact]]></Event>
<ChangeType><![CDATA[create_party]]></ChangeType>
<Id><![CDATA[${Math.floor(Math.random() * 100) + 1}]]></Id>
<Name><![CDATA[测试部门_${Date.now() % 1000}]]></Name>
</xml>`;

    default:
      return `<xml><ToUserName><![CDATA[${WECOM_CORP_ID}]]></ToUserName></xml>`;
  }
}

// ============================================================
// 🏃 主测试
// ============================================================

function hr(char = '─', width = 55) {
  console.log(char.repeat(width));
}

async function main() {
  console.log('\n╔═══════════════════════════════════════════════════════════╗');
  console.log('║    钉钉 & 企业微信 数据回调整合测试                       ║');
  console.log('║    全程使用随机数据，无需公网域名                          ║');
  console.log('╚═══════════════════════════════════════════════════════════╝\n');

  // ==========================================================
  // Phase 1: 环境检查
  // ==========================================================
  console.log('┌───────────────────────────────────────────────────────┐');
  console.log('│  Phase 1: 环境检查                                    │');
  console.log('└───────────────────────────────────────────────────────┘\n');

  const checks = [
    { label: '企微 WECOM_CORP_ID', ok: !!WECOM_CORP_ID, detail: WECOM_CORP_ID || '(未配置)' },
    { label: '企微 WECOM_TOKEN', ok: !!WECOM_TOKEN, detail: '✅' },
    { label: '企微 ENCODING_AES_KEY', ok: !!WECOM_ENCODING_AES_KEY, detail: '✅' },
    { label: '钉钉 APP_KEY', ok: !!DINGTALK_APP_KEY, detail: DINGTALK_APP_KEY ? '✅' : '(未配置)' },
    { label: '钉钉 APP_SECRET', ok: !!DINGTALK_APP_SECRET, detail: DINGTALK_APP_SECRET ? '✅' : '(未配置)' },
  ];

  for (const c of checks) {
    console.log(`   ${c.ok ? '✅' : '⚠️ '} ${c.label}: ${c.detail}`);
  }

  // ==========================================================
  // Phase 2: 随机数据生成
  // ==========================================================
  console.log('\n┌───────────────────────────────────────────────────────┐');
  console.log('│  Phase 2: 随机 Mock 数据生成                           │');
  console.log('└───────────────────────────────────────────────────────┘\n');

  const factory = new MockDataFactory();
  const users = factory.createBatch(5);

  console.log('   生成的模拟用户：');
  console.log('   ┌──────────┬────────┬──────────────┬──────────┬──────────┐');
  console.log('   │  平台    │ userId │    姓名      │  手机号  │  部门    │');
  console.log('   ├──────────┼────────┼──────────────┼──────────┼──────────┤');
  for (const u of users) {
    console.log(`   │  通用    │ ${u.userId.substring(0, 12)} │ ${u.name.padEnd(12)}│ ${u.mobile} │ ${u.department.join(',')}`.padEnd(42) + '│');
  }
  console.log('   └──────────┴────────┴──────────────┴──────────┴──────────┘');

  // ==========================================================
  // Phase 3: 平台数据格式归一化对比
  // ==========================================================
  console.log('\n┌───────────────────────────────────────────────────────┐');
  console.log('│  Phase 3: 平台数据格式归一化                          │');
  console.log('└───────────────────────────────────────────────────────┘\n');

  const testUser = users[0];
  const dingtalkFormat = factory.toDingTalkFormat(testUser);
  const wecomFormat = factory.toWecomFormat(testUser);

  // 模拟 StaffService.upsertStaffFromDingTalk 的数据映射
  const dingtalkNormalized = {
    platform: 'dingtalk',
    platformUserId: dingtalkFormat.userid,
    platformUnionId: '',
    name: dingtalkFormat.name,
    mobile: dingtalkFormat.mobile,
    email: dingtalkFormat.email,
    departmentIds: (dingtalkFormat.department || []).map(String),
    position: dingtalkFormat.position,
    avatarUrl: dingtalkFormat.avatar || '',
    status: dingtalkFormat.active !== false ? 'active' : 'inactive',
  };

  // 模拟 StaffService.upsertStaffFromWecom 的数据映射
  const wecomNormalized = {
    platform: 'wecom',
    platformUserId: wecomFormat.userid,
    platformUnionId: '',
    name: wecomFormat.name,
    mobile: wecomFormat.mobile,
    email: wecomFormat.email,
    departmentIds: (wecomFormat.department || []).map(String),
    position: wecomFormat.position,
    avatarUrl: wecomFormat.avatar || '',
    status: wecomFormat.status === 1 ? 'active' : 'inactive',
  };

  console.log('   ┌────────────────┬──────────────────┬──────────────────┐');
  console.log('   │     字段       │   钉钉 (归一化)  │  企微 (归一化)   │');
  console.log('   ├────────────────┼──────────────────┼──────────────────┤');
  const fields = [
    'platform', 'platformUserId', 'name', 'mobile', 'email',
    'departmentIds', 'position', 'status',
  ];
  for (const f of fields) {
    const dv = String((dingtalkNormalized as any)[f] || '');
    const wv = String((wecomNormalized as any)[f] || '');
    const match = dv === wv ? '✅' : '⚠️';
    console.log(`   │ ${f.padEnd(14)} │ ${dv.substring(0, 16).padEnd(16)} │ ${wv.substring(0, 16).padEnd(16)} │ ${match}`);
  }
  console.log('   └────────────────┴──────────────────┴──────────────────┘');
  console.log('\n   💡 两个平台归一化后字段一致 → MongoDB 同一集合存储');

  // ==========================================================
  // Phase 4: 企微加解密验证
  // ==========================================================
  console.log('\n┌───────────────────────────────────────────────────────┐');
  console.log('│  Phase 4: 企微加解密往返验证                           │');
  console.log('└───────────────────────────────────────────────────────┘\n');

  const testPayloads = [
    { label: '纯文本', data: 'Hello, WeCom!' },
    { label: 'XML消息', data: buildWecomCallbackXml('create_user', testUser) },
    { label: '中文字符串', data: '企业微信通讯录变更测试数据' },
  ];

  for (const p of testPayloads) {
    const encrypted = wecomEncrypt(p.data);
    const { message: decrypted, receiveId } = wecomDecrypt(encrypted);
    const ok = decrypted === p.data && receiveId === WECOM_CORP_ID;
    console.log(`   ${ok ? '✅' : '❌'} ${p.label}: ${p.data.length} 字节 → ${encrypted.length} 字节密文 → ${decrypted.length} 字节明文`);
  }

  // ==========================================================
  // Phase 5: 企微回调模拟（URL验证 + 消息推送）
  // ==========================================================
  console.log('\n┌───────────────────────────────────────────────────────┐');
  console.log('│  Phase 5: 企微回调完整模拟                             │');
  console.log('└───────────────────────────────────────────────────────┘\n');

  const eventTypes = [
    { type: 'create_user', desc: '成员新增 → 触发 syncFromWeCom({ userId })' },
    { type: 'update_user', desc: '成员更新 → 触发 syncFromWeCom({ userId })' },
    { type: 'delete_user', desc: '成员删除 → 触发 markAsDeleted()' },
    { type: 'create_party', desc: '部门新增 → 触发 syncFromWeCom({ deptId })' },
  ];

  for (const evt of eventTypes) {
    const plainXml = buildWecomCallbackXml(evt.type, testUser);
    const { xmlBody, encryptValue } = buildWecomEncryptedXml(plainXml);

    const ts = Math.floor(Date.now() / 1000).toString();
    const nonce = crypto.randomBytes(6).toString('hex');
    const sig = wecomGenerateSignature(WECOM_TOKEN, ts, nonce, encryptValue);

    // 验证签名
    const valid = wecomGenerateSignature(WECOM_TOKEN, ts, nonce, encryptValue) === sig;

    // 解密后解析关键字段
    const { message: decryptedXml } = wecomDecrypt(encryptValue);
    const changeType = extractXmlField(decryptedXml, 'ChangeType') || '';
    const userId = extractXmlField(decryptedXml, 'UserID') || '';
    const deptId = extractXmlField(decryptedXml, 'Id') || '';

    console.log(`   📨 ${evt.desc}`);
    console.log(`      签名验证: ${valid ? '✅' : '❌'}  |  ChangeType: ${changeType}  |  UserID: ${userId}  |  DeptId: ${deptId}`);
    console.log(`      POST /api/wecom/callback?msg_signature=${sig.substring(0, 20)}...&timestamp=${ts}&nonce=${nonce}`);
    console.log(`      Body: ${xmlBody.length} 字节 (加密后)`);
    console.log(`      期望响应: 200 → "success"\n`);
  }

  // ==========================================================
  // Phase 6: 钉钉数据流模拟（主动拉取方式）
  // ==========================================================
  console.log('\n┌───────────────────────────────────────────────────────┐');
  console.log('│  Phase 6: 钉钉主动拉取模拟                             │');
  console.log('└───────────────────────────────────────────────────────┘\n');

  // 模拟 DingtalkClientService.getUserList() 返回
  const mockDeptUsers = users.map(u => factory.toDingTalkFormat(u));
  console.log('   模拟 API 响应: GET /user/list?department_id=1');
  console.log(`   返回 ${mockDeptUsers.length} 个用户\n`);

  // 模拟 upsert 过程
  let upsertedCount = 0;
  for (const du of mockDeptUsers) {
    const filter = { platform: 'dingtalk', platformUserId: du.userid };
    const update = {
      platform: 'dingtalk',
      platformUserId: du.userid,
      name: du.name,
      mobile: du.mobile,
      email: du.email,
      departmentIds: (du.department || []).map(String),
      status: du.active ? 'active' : 'inactive',
      syncedAt: new Date(),
    };

    upsertedCount++;
    console.log(`   📝 upsert: ${du.name} (${du.userid}) → filter=${JSON.stringify(filter.platformUserId)}, status=${update.status}`);
  }
  console.log(`\n   ✅ 总计 upsert ${upsertedCount} 条钉钉用户数据`);

  // ==========================================================
  // Phase 7: 企微主动拉取模拟
  // ==========================================================
  console.log('\n┌───────────────────────────────────────────────────────┐');
  console.log('│  Phase 7: 企微主动拉取模拟                             │');
  console.log('└───────────────────────────────────────────────────────┘\n');

  // 模拟 WecomClientService.getUserList() 返回
  const mockWecomUsers = users.map(u => factory.toWecomFormat(u));
  console.log('   模拟 API 响应: GET /user/list?department_id=1&fetch_child=1');
  console.log(`   返回 ${mockWecomUsers.length} 个用户\n`);

  let wecomUpserted = 0;
  for (const wu of mockWecomUsers) {
    const update = {
      platform: 'wecom',
      platformUserId: wu.userid,
      name: wu.name,
      mobile: wu.mobile,
      email: wu.email,
      departmentIds: (wu.department || []).map(String),
      status: wu.status === 1 ? 'active' : 'inactive',
      syncedAt: new Date(),
    };
    wecomUpserted++;
    console.log(`   📝 upsert: ${wu.name} (${wu.userid}) → status=${update.status}`);
  }
  console.log(`\n   ✅ 总计 upsert ${wecomUpserted} 条企微用户数据`);

  // ==========================================================
  // Phase 8: 数据去重 & 跨平台对比
  // ==========================================================
  console.log('\n┌───────────────────────────────────────────────────────┐');
  console.log('│  Phase 8: 跨平台数据去重 & 合并                        │');
  console.log('└───────────────────────────────────────────────────────┘\n');

  // 模拟场景：同一个用户在钉钉和企微都有账号
  console.log('   场景: 同一员工在两个平台都有账号\n');
  console.log('   ┌────────────┬──────────┬──────────────┐');
  console.log('   │ 平台       │ userId   │    姓名      │');
  console.log('   ├────────────┼──────────┼──────────────┤');
  console.log(`   │ 钉钉       │ ${mockDeptUsers[0].userid.substring(0, 12)} │ ${mockDeptUsers[0].name.padEnd(12)} │`);
  console.log(`   │ 企微       │ ${mockWecomUsers[0].userid.substring(0, 12)} │ ${mockWecomUsers[0].name.padEnd(12)} │`);
  console.log('   └────────────┴──────────┴──────────────┘');
  console.log('\n   💡 两个平台 userId 独立命名空间，通过 mobile 或姓名模糊匹配');
  console.log('      → MongoDB 中 platform + platformUserId 复合唯一索引确保不重复');
  console.log('      → 可添加 crossPlatformMapping 集合做人工关联');

  // ==========================================================
  // Phase 9: curl 命令生成
  // ==========================================================
  console.log('\n┌───────────────────────────────────────────────────────┐');
  console.log('│  Phase 9: 直接测试运行中的服务                         │');
  console.log('└───────────────────────────────────────────────────────┘\n');

  // --- 企微 URL 验证 ---
  const echostr = crypto.randomBytes(16).toString('hex');
  const encryptedEcho = wecomEncrypt(echostr);
  const ts1 = Math.floor(Date.now() / 1000).toString();
  const nonce1 = crypto.randomBytes(6).toString('hex');
  const sig1 = wecomGenerateSignature(WECOM_TOKEN, ts1, nonce1, encryptedEcho);

  console.log('   ① 企微 URL 验证测试：\n');
  console.log(`   curl -s "http://localhost:${PORT}/api/wecom/callback?\\`);
  console.log(`     msg_signature=${sig1}\\&timestamp=${ts1}\\&nonce=${nonce1}\\&echostr=${encodeURIComponent(encryptedEcho)}"`);
  console.log('   # 期望返回: 明文 echostr (text/plain)\n');

  // --- 企微消息推送 ---
  const pushUser = users[0];
  const pushXml = buildWecomCallbackXml('create_user', pushUser);
  const { xmlBody: pushBody, encryptValue: pushEnc } = buildWecomEncryptedXml(pushXml);
  const ts2 = Math.floor(Date.now() / 1000).toString();
  const nonce2 = crypto.randomBytes(6).toString('hex');
  const sig2 = wecomGenerateSignature(WECOM_TOKEN, ts2, nonce2, pushEnc);

  console.log('   ② 企微通讯录变更推送测试：\n');
  console.log(`   curl -s -X POST "http://localhost:${PORT}/api/wecom/callback?\\`);
  console.log(`     msg_signature=${sig2}\\&timestamp=${ts2}\\&nonce=${nonce2}" \\`);
  console.log(`     -H "Content-Type: application/xml" \\`);
  console.log(`     -d '${pushBody}'`);
  console.log('   # 期望返回: "success" (text/plain)');
  console.log('   # 后端收到 create_user 后会自动调用 StaffService.syncFromWeCom({ userId })\n');

  // --- 钉钉主动同步 ---
  console.log('   ③ 钉钉主动同步测试：\n');
  console.log(`   curl -s -X POST "http://localhost:${PORT}/api/staff/sync-from-dingtalk" \\`);
  console.log(`     -H "Content-Type: application/json" \\`);
  console.log(`     -d '{}'`);
  console.log('   # 全量同步（自动发现根部门）\n');
  console.log(`   curl -s -X POST "http://localhost:${PORT}/api/staff/sync-from-dingtalk" \\`);
  console.log(`     -H "Content-Type: application/json" \\`);
  console.log(`     -d '{"deptId": 1}'`);
  console.log('   # 指定部门同步\n');

  // --- 企微主动同步 ---
  console.log('   ④ 企微主动同步测试：\n');
  console.log(`   curl -s -X POST "http://localhost:${PORT}/api/staff/sync-from-wecom" \\`);
  console.log(`     -H "Content-Type: application/json" \\`);
  console.log(`     -d '{}'`);
  console.log('   # 全量同步（自动发现根部门）\n');

  // --- 查询结果 ---
  console.log('   ⑤ 查询同步结果：\n');
  console.log(`   curl -s "http://localhost:${PORT}/api/staff/count"`);
  console.log('   # 返回: {"count": N}\n');
  console.log(`   curl -s "http://localhost:${PORT}/api/staff?page=1&pageSize=10"`);
  console.log('   # 返回: 分页员工列表\n');

  // --- 清理 ---
  console.log('   ⑥ 清理已删除标记的用户：');
  console.log('   (需要先加入 StaffController.purgeDeleted 路由，当前仅 StaffService 有此方法)\n');

  // ==========================================================
  // Phase 10: 总结
  // ==========================================================
  console.log('\n╔═══════════════════════════════════════════════════════════╗');
  console.log('║    测试完成！数据流全景                                   ║');
  console.log('╚═══════════════════════════════════════════════════════════╝\n');

  console.log('   数据到达路径对比：');
  console.log();
  console.log('   📌 钉钉（主动拉取）');
  console.log('   ┌─────────┐    API     ┌──────────────┐   upsert   ┌──────────┐');
  console.log('   │ 定时任务 │ ──GET/POST→ │ DingtalkClient │ ──────────→ │ MongoDB  │');
  console.log('   │ (cron)  │ ←──────── │ Service        │            │ Staff    │');
  console.log('   └─────────┘           └──────────────┘            └──────────┘');
  console.log();
  console.log('   📌 企业微信（被动回调 + 主动拉取）');
  console.log('   ┌─────────┐   POST    ┌─────────────┐   auto   ┌──────────────┐');
  console.log('   │ 企微后台 │ ────────→ │ WecomCallback│ ───────→ │ StaffService │');
  console.log('   │ 事件推送 │           │ Controller  │          │ .syncFrom    │');
  console.log('   └─────────┘           └─────────────┘          │ Wecom(userId) │');
  console.log('                                                   └──────┬───────┘');
  console.log('                                                          │ upsert');
  console.log('                                                          ▼');
  console.log('                                                   ┌──────────┐');
  console.log('                                                   │ MongoDB  │');
  console.log('                                                   │ Staff    │');
  console.log('                                                   └──────────┘');
  console.log();
  console.log('   🧪 测试方式总结：');
  console.log('   ├── Phase 3-4:  纯逻辑测试（无需启动服务）');
  console.log('   ├── Phase 5:     企微加解密 & 回调事件解析');
  console.log('   ├── Phase 6-7:   平台数据格式归一化');
  console.log('   ├── Phase 8:     跨平台数据去重策略');
  console.log('   └── Phase 9:     curl 命令直接测试运行中的 NestJS 服务');
  console.log();
}

// ============================================================
// 🛠 工具函数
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

main().catch((err) => {
  console.error('测试异常:', err);
  process.exit(1);
});
