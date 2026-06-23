export interface IRobot {
  _id?: string;
  name: string;
  webhookUrl: string;
  secret?: string;
  keyword?: string;
  enabled: boolean;
  description?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

/** 列表/详情返回的机器人类型（别名） */
export type Robot = IRobot;

/** 创建机器人表单 */
export interface CreateRobotForm {
  name: string;
  webhookUrl: string;
  secret?: string;
  keyword?: string;
  enabled?: boolean;
  description?: string;
}

/** 更新机器人表单 */
export interface UpdateRobotForm {
  name?: string;
  webhookUrl?: string;
  secret?: string;
  keyword?: string;
  enabled?: boolean;
  description?: string;
}
