import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type StaffDocument = HydratedDocument<Staff>;

export enum Platform {
  DINGTALK = 'dingtalk',
  WECOM = 'wecom',
}

export enum StaffStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
  DELETED = 'deleted',
}

@Schema({ timestamps: true })
export class Staff {
  @Prop({ type: String, required: true, enum: Platform })
  platform!: Platform;

  @Prop({ type: String, required: true })
  platformUserId!: string;

  @Prop({ type: String })
  platformUnionId?: string;

  @Prop({ type: String, required: true })
  name!: string;

  @Prop({ type: String })
  mobile?: string;

  @Prop({ type: String })
  email?: string;

  @Prop({ type: [String], default: [] })
  departmentIds?: string[];

  @Prop({ type: [String], default: [] })
  departmentNames?: string[];

  @Prop({ type: String })
  position?: string;

  @Prop({ type: String })
  avatarUrl?: string;

  @Prop({ type: String, enum: StaffStatus, default: StaffStatus.ACTIVE })
  status?: StaffStatus;

  @Prop({ type: Object })
  rawData?: Record<string, any>;

  @Prop({ type: Date })
  syncedAt?: Date;
}

export const StaffSchema = SchemaFactory.createForClass(Staff);

StaffSchema.index(
  { platform: 1, platformUserId: 1 },
  { unique: true },
);

StaffSchema.index({ mobile: 1 });

StaffSchema.index({ platformUnionId: 1 });