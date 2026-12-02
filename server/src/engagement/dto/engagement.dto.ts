import { ArrayNotEmpty, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { Type } from 'class-transformer';

/* ---------- 评论 ---------- */

export class IngestCommentDto {
  @Type(() => Number)
  @IsInt()
  accountId: number;

  @IsString()
  platform: string;

  @IsOptional()
  @IsString()
  platformCommentId?: string;

  @IsString()
  contentText: string;

  @IsOptional()
  @IsString()
  authorName?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sourceContentId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;
}

export class BatchIngestDto {
  @IsArray()
  @ArrayNotEmpty()
  items: IngestCommentDto[];
}

export class ReplyCommentDto {
  @IsOptional()
  @IsString()
  replyText?: string;

  /** 强制人工接管（跳过自动回复） */
  @IsOptional()
  @IsBoolean()
  manual?: boolean;
}

/* ---------- 私信 ---------- */

export class CreateSessionDto {
  @Type(() => Number)
  @IsInt()
  accountId: number;

  @IsString()
  platform: string;

  @IsOptional()
  @IsString()
  platformUserId?: string;

  @IsOptional()
  @IsString()
  userNick?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sourceCommentId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;
}

export class SendMessageDto {
  @IsString()
  content: string;

  /** 是否附带平台官方留资卡（合规留资） */
  @IsOptional()
  @IsBoolean()
  leadCard?: boolean;
}

export class AssignSessionDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  assignedTo?: number;

  @IsOptional()
  @IsString()
  assignedName?: string;

  @IsOptional()
  @IsIn(['open', 'pending', 'closed'])
  status?: string;
}

/* ---------- 线索 ---------- */

export class CreateLeadDto {
  @IsString()
  sourcePlatform: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sourceAccountId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sourceContentId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sourceCommentId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sourceSessionId?: number;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  contactName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  utmSource?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  utmMedium?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  utmCampaign?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  experimentId?: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  variantKey?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;
}

export class UpdateLeadDto {
  @IsOptional()
  @IsIn(['new', 'contacted', 'qualified', 'lost'])
  contactStatus?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  email?: string;

  @IsOptional()
  @IsBoolean()
  consentFlag?: boolean;

  /** 用户要求停止触达：置 true 后不允许再自动触达 */
  @IsOptional()
  @IsBoolean()
  stopFlag?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  assignedTo?: number;

  @IsOptional()
  @IsString()
  assignedName?: string;

  @IsOptional()
  @IsString()
  remark?: string;
}

/* ---------- 线索跟进闭环 ---------- */

export class CreateLeadActivityDto {
  @IsIn(['note', 'call', 'wechat', 'dm', 'status', 'assign', 'system'])
  type: string;

  @IsString()
  @MaxLength(2000)
  content: string;

  @IsOptional()
  @IsIn(['new', 'contacted', 'qualified', 'lost'])
  toStatus?: string;

  /** 下次跟进时间（ISO 字符串），留空表示清除 */
  @IsOptional()
  @IsString()
  nextFollowUpAt?: string;
}

export class BulkAssignLeadsDto {
  @IsArray()
  @ArrayNotEmpty()
  ids: number[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  assignedTo?: number;

  @IsOptional()
  @IsString()
  assignedName?: string;
}

export class AutoAssignLeadsDto {
  /** 指定线索；不传则从公海按 limit 取 */
  @IsOptional()
  @IsArray()
  ids?: number[];

  @IsArray()
  @ArrayNotEmpty()
  assignees: { id?: number; name: string }[];

  /** round_robin(默认) / by_score(高意向优先分给靠前成员) */
  @IsOptional()
  @IsIn(['round_robin', 'by_score'])
  strategy?: string;

  /** 未指定 ids 时，是否只取公海（默认 true） */
  @IsOptional()
  @IsBoolean()
  fromPool?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  limit?: number;
}

/* ---------- 客户主数据 ---------- */

export class UpdateContactDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  remark?: string;
}

export class MergeContactsDto {
  @IsArray()
  @ArrayNotEmpty()
  ids: number[];
}

/* ---------- 线索导入 ---------- */

export class ImportLeadsDto {
  /** 前端解析后的行（CSV 表头 → 字段），最多取前 1000 条 */
  @IsArray()
  @ArrayNotEmpty()
  rows: Record<string, any>[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;
}

/* ---------- 渠道成本与 ROI ---------- */

export class CreateChannelCostDto {
  /** 渠道：与线索 utmSource 或 sourcePlatform 对齐 */
  @IsString()
  @MaxLength(64)
  channel: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  campaign?: string;

  @IsOptional()
  @IsString()
  periodStart?: string;

  @IsOptional()
  @IsString()
  periodEnd?: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  amount: number;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  note?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;
}

/* ---------- 话术与规则 ---------- */

export class CreateRuleDto {
  @IsIn(['consult', 'aftersale', 'complaint', 'praise', 'spam', 'competitor', 'other'])
  intent: string;

  @IsOptional()
  @IsString()
  platform?: string;

  @IsArray()
  @ArrayNotEmpty()
  variants: string[];

  @IsOptional()
  @IsBoolean()
  autoReply?: boolean;

  @IsOptional()
  @IsObject()
  frequency?: Record<string, number>;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;
}

export class UpdateRuleDto {
  @IsOptional()
  @IsArray()
  variants?: string[];

  @IsOptional()
  @IsBoolean()
  autoReply?: boolean;

  @IsOptional()
  @IsObject()
  frequency?: Record<string, number>;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}
