import { Type } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

/** 分页 + 关键字查询基类，列表接口统一继承。 */
export class PageQueryDto {
  @IsOptional()
  @Transform(({ value }) => Number(value ?? 1))
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @Transform(({ value }) => Number(value ?? 20))
  @IsInt()
  @Min(1)
  @Max(200)
  pageSize: number = 20;

  @IsOptional()
  @IsString()
  keyword?: string;
}

/** 分页结果结构，与前端 BaseTable 的 fetch 契约一致。 */
export interface PageResult<T> {
  list: T[];
  total: number;
  page: number;
  pageSize: number;
}

/**
 * 归一化分页参数。
 * 调用方完全不带 page / pageSize 时，DTO 上的默认值不一定被 class-transformer 填上，
 * 直接用会让 skip 变成 NaN 并抛 500；这里统一兜底成 1 / 20。
 */
function normalize(query: PageQueryDto): { page: number; pageSize: number } {
  const page = Number(query?.page) > 0 ? Number(query.page) : 1;
  const pageSize = Number(query?.pageSize) > 0 ? Number(query.pageSize) : 20;
  return { page, pageSize };
}

/** 构造分页结果 */
export function toPageResult<T>(list: T[], total: number, query: PageQueryDto): PageResult<T> {
  const { page, pageSize } = normalize(query);
  return { list, total, page, pageSize };
}

/** TypeORM findAndCount 的 skip/take 参数 */
export function toSkipTake(query: PageQueryDto): { skip: number; take: number } {
  const { page, pageSize } = normalize(query);
  return { skip: (page - 1) * pageSize, take: pageSize };
}

/** 让 Controller 的返回类型声明更清晰（仅做类型占位） */
export function PageResultType<T>(_type: Type<T>): any {
  return Object;
}
