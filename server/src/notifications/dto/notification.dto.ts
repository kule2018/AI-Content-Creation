import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { PageQueryDto } from '../../common/pagination';

/** 通知级别（success 用于「已自动恢复」这类正向回执） */
export const NOTIFICATION_LEVELS = ['info', 'success', 'warning', 'danger'] as const;
/** 通知分类，与前端筛选一致 */
export const NOTIFICATION_CATEGORIES = ['publish', 'account', 'engagement', 'compliance', 'system'] as const;

/** 创建通知：业务侧走 NotificationsService.push()，此 DTO 供手动补发 / 联调使用 */
export class CreateNotificationDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;

  /** 定向接收者；为空表示团队广播 */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  userId?: number;

  @IsOptional()
  @IsIn(NOTIFICATION_LEVELS as unknown as string[])
  level?: string;

  @IsOptional()
  @IsIn(NOTIFICATION_CATEGORIES as unknown as string[])
  category?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  title: string;

  @IsString()
  @IsNotEmpty()
  text: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  linkPath?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  source?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  dedupeKey?: string;
}

/** 通知列表查询：分页 + 团队 / 级别 / 分类 / 已读状态筛选 */
export class NotificationQueryDto extends PageQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;

  @IsOptional()
  @IsIn(NOTIFICATION_LEVELS as unknown as string[])
  level?: string;

  @IsOptional()
  @IsIn(NOTIFICATION_CATEGORIES as unknown as string[])
  category?: string;

  /** all（默认）/ unread / read */
  @IsOptional()
  @IsIn(['all', 'unread', 'read'])
  status?: 'all' | 'unread' | 'read';
}
