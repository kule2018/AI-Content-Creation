import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

/**
 * 合规预检入参。
 * 单条走 text，批量走 texts（二选一，优先 texts）；
 * mask=true 时额外返回打码后的文本，便于「一键改成可发布版本」。
 */
export class ScanTextDto {
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  text?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  texts?: string[];

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  mask?: boolean;

  /** 指定团队词库（非管理员会被收敛回自己的团队） */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;
}

/**
 * 敏感词批量导入：
 *  - words 支持「每行一个词」的纯文本，或 `词,类别,等级,处置` 的行格式（逗号支持中英文）；
 *  - 行内未声明的字段回落到 level / action / category 默认值。
 */
export class BulkWordDto {
  @IsString()
  @IsNotEmpty()
  @MinLength(1)
  words: string;

  @IsOptional()
  @IsIn(['low', 'medium', 'high'])
  level?: string;

  @IsOptional()
  @IsIn(['block', 'mask', 'review'])
  action?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  category?: string;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  enabled?: boolean;

  /** 导入到指定团队词库；不传则由 JWT 团队收敛（管理员不传 → 平台通用词库） */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;
}
