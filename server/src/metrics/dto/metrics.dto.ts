import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { PageQueryDto } from '../../common/pagination';

/** 数据回填入参：按任务 / 时间窗口 / 数量上限拉取 */
export class SyncMetricsDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @Type(() => Number)
  @IsInt({ each: true })
  taskIds?: number[];

  /** 只回填最近 N 天完成的任务（默认 7 天） */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  days?: number;

  /** 单次最多处理多少个任务（默认 50，防止一次打爆平台配额） */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;
}

/** 指标列表筛选 */
export class MetricQueryDto extends PageQueryDto {
  @IsOptional()
  @IsString()
  platform?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  accountId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;

  @IsOptional()
  @IsIn(['all', 'synced', 'stale'])
  status?: 'all' | 'synced' | 'stale';
}

/** 汇总查询 */
export class MetricSummaryQueryDto {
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
