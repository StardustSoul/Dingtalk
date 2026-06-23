import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type RobotDocument = HydratedDocument<Robot>;

@Schema({ timestamps: true })
export class Robot {
  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, required: true, trim: true })
  webhookUrl!: string;

  @Prop({ type: String, default: '' })
  secret!: string;

  @Prop({ type: String, default: '' })
  keyword!: string;

  @Prop({ type: Boolean, default: true })
  enabled!: boolean;

  @Prop({ type: String, default: '' })
  description!: string;
}

export const RobotSchema = SchemaFactory.createForClass(Robot);
