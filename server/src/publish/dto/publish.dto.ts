import { ArrayMaxSize, ArrayNotEmpty, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, MaxLength } from 'class-validator';
import { Type } from 'class-transformer';

export class CreatePublishTaskDto {
  @Type(() => Number)
  @IsInt()
  accountId: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  contentId?: number;

  @IsString()
  @MaxLength(200)
  title: string;

  @IsString()
  body: string;

  /** 使用的平台差异化版本（由 createFromContent 内部写入，用于版本效果归因） */
  @IsOptional()
  @IsString()
  @MaxLength(32)
  variantPlatform?: string;

  @IsOptional()
  @IsArray()
  assetKeys?: string[];

  /** 计划发布时间（ISO 字符串），留空表示立即发布 */
  @IsOptional()
  @IsString()
  scheduledAt?: string;

  /**
   * 发布时间随机化窗口（分钟）。
   * 在 [计划时刻 - 窗口, 计划时刻 + 窗口] 内随机取点，降低机械行为特征。
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  jitterMinutes?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  maxRetry?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;
}

export class UpdatePublishTaskDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  body?: string;

  @IsOptional()
  @IsString()
  scheduledAt?: string;

  @IsOptional()
  @IsArray()
  assetKeys?: string[];

  @IsOptional()
  @IsIn(['draft', 'scheduled', 'cancelled'])
  status?: string;
}

export class BatchRetryDto {
  @IsArray()
  @Type(() => Number)
  ids: number[];
}

/**
 * 从内容库一键发布：一条内容 × 多个账号 = 多条任务。
 * 校验在服务端完成（审核状态 / 账号可用性 / 合规词 / 重复排期），前端只负责选。
 */
export class PublishFromContentDto {
  @Type(() => Number)
  @IsInt()
  contentId: number;

  /** 目标账号（可多选，批量矩阵分发） */
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(50)
  @Type(() => Number)
  @IsInt({ each: true })
  accountIds: number[];

  /**
   * 是否按「账号所属平台」使用内容的多平台差异化版本（title / body / tags）。
   * 默认 false 保持原样分发；开启后未生成版本的账号自动回退原稿并在结果里逐条说明。
   */
  @IsOptional()
  @IsBoolean()
  usePlatformVariants?: boolean;

  @IsOptional()
  @IsString()
  scheduledAt?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  jitterMinutes?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  maxRetry?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;
}
