import { IsIn, IsInt, IsOptional, Min } from 'class-validator';
import { Type } from 'class-transformer';

/** 全局搜索查询参数 */
export class SearchQueryDto {
  /** 关键词（标题 / 正文 / 标签模糊匹配） */
  @IsOptional()
  q?: string;

  /** 按标签过滤（与统一标签体系一致，小写匹配） */
  @IsOptional()
  tag?: string;

  /** 限定类型：素材 / 内容 / 选题 */
  @IsOptional()
  @IsIn(['asset', 'content', 'topic'])
  type?: 'asset' | 'content' | 'topic';

  /** 团队（留空 = 当前用户可见团队范围） */
  @IsOptional()
  teamId?: string;

  /** 每页条数上限（默认 20） */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number;

  /** 页码（默认 1，从 1 开始） */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;
}
