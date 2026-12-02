import { ArrayNotEmpty, IsArray, IsInt } from 'class-validator';
import { Type } from 'class-transformer';

/**
 * 批量操作通用入参：一组整数 ID。
 * 用于批量删除 / 恢复等场景；单条失败在 Service 层按项返回，不影响整体。
 */
export class BatchIdsDto {
  @IsArray()
  @ArrayNotEmpty()
  @Type(() => Number)
  @IsInt({ each: true })
  ids: number[];
}
