import { ArrayNotEmpty, IsArray, IsIn, IsInt, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';
import { Type } from 'class-transformer';

export class UpdateAssetDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  name?: string;

  @IsOptional()
  @IsArray()
  tags?: string[];

  /** 各平台适配状态：{ douyin: true, xiaohongshu: false } */
  @IsOptional()
  @IsObject()
  platformReady?: Record<string, boolean>;

  @IsOptional()
  @IsObject()
  metadata?: Record<string, any>;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;
}

/** 平台适配预处理：记录规格请求，真实转码由 Worker 执行 */
export class AdaptAssetDto {
  @IsString()
  platform: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  ratio?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  bitrateKbps?: number;

  /** 是否同时生成封面候选 */
  @IsOptional()
  generateCover?: boolean;
}

/** 标签批量操作 */
export class TagAssetsDto {
  @IsArray()
  @ArrayNotEmpty()
  ids: number[];

  @IsArray()
  tags: string[];

  @IsOptional()
  @IsIn(['append', 'replace'])
  mode?: string;
}
