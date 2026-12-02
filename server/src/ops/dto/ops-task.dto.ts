import { IsArray, IsIn, IsInt, IsOptional, IsString, MaxLength, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';

export const OPS_TASK_TYPES = ['topic', 'content', 'review', 'publish', 'custom'];
export const OPS_TASK_STATUS = ['todo', 'doing', 'review', 'done'];
export const OPS_TASK_PRIORITY = ['low', 'medium', 'high'];

export class CreateOpsTaskDto {
  @IsString()
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsIn(OPS_TASK_TYPES)
  type?: string;

  @IsOptional()
  @IsIn(OPS_TASK_STATUS)
  status?: string;

  @IsOptional()
  @IsIn(OPS_TASK_PRIORITY)
  priority?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  assigneeId?: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  assigneeName?: string;

  /** ISO 时间字符串；留空表示无截止日期 */
  @IsOptional()
  @IsString()
  @MaxLength(32)
  dueAt?: string;

  @IsOptional()
  @IsIn(['content', 'topic', 'goal'])
  sourceType?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sourceId?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  sourceTitle?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;
}

export class UpdateOpsTaskDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsIn(OPS_TASK_TYPES)
  type?: string;

  @IsOptional()
  @IsIn(OPS_TASK_STATUS)
  status?: string;

  @IsOptional()
  @IsIn(OPS_TASK_PRIORITY)
  priority?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  assigneeId?: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  assigneeName?: string;

  /** 传空字符串清除截止日期 */
  @IsOptional()
  @IsString()
  @MaxLength(32)
  dueAt?: string;
}

/** AI 把一个运营目标拆成多条可执行的生产任务 */
export class AiBreakdownDto {
  @IsString()
  @MaxLength(500)
  goal: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  platform?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  dueAt?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(8)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  modelId?: number;

  @IsOptional()
  @IsString()
  modelKey?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;
}

/** 批量状态流转（看板拖动 / 批量完成） */
export class BatchStatusDto {
  @IsArray()
  @Type(() => Number)
  @IsInt({ each: true })
  ids: number[];

  @IsIn(OPS_TASK_STATUS)
  status: string;
}
