/**
 * 企业微信回调消息类型定义
 */

/** 解密后的推送 XML 消息体 */
export interface WecomCallbackMessage {
  /** 企业微信 CorpID */
  ToUserName: string;
  /** 成员 UserID */
  FromUserName: string;
  /** 消息创建时间（Unix 时间戳） */
  CreateTime: string;
  /** 消息类型：event | text | image 等 */
  MsgType: string;
  /** 事件类型（MsgType=event 时） */
  Event?: string;
  /** 变更类型（Event=change_contact 时） */
  ChangeType?: string;
  /** 成员 UserID（通讯录变更事件） */
  UserID?: string;
  /** 部门 ID（通讯录变更事件） */
  Id?: string;
  /** 新的成员 UserID（成员改名事件） */
  NewUserID?: string;
  /** 扩展属性 */
  [key: string]: any;
}

/** 通讯录变更事件类型 */
export type ChangeContactType =
  | 'create_user'
  | 'update_user'
  | 'delete_user'
  | 'create_party'
  | 'update_party'
  | 'delete_party';
