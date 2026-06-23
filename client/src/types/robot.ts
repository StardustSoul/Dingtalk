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
