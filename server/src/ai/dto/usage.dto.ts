import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { PageQueryDto } from '../../common/pagination';

/** 用量明细查询：默认 30 天，可按模型 / 场景 / 团队过滤 */
export class UsageQueryDto extends PageQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  days?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;

  @IsOptional()
  @IsString()
  modelKey?: string;

  @IsOptional()
  @IsIn(['content_generate', 'prompt_test', 'model_test', 'invoke'])
  scene?: string;
}

/** 汇总查询：只有时间窗与团队，不做分页 */
export class UsageSummaryQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  days?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;
}
