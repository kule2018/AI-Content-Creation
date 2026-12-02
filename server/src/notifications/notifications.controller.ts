import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { CreateNotificationDto, NotificationQueryDto } from './dto/notification.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { tenantScope } from '../auth/tenant';
import type { RequestUser } from '../auth/jwt.strategy';

/**
 * 通知中心接口：/api/notifications/*
 *  - GET    /api/notifications                列表（团队 / 级别 / 分类 / 已读状态 + 关键字）
 *  - GET    /api/notifications/unread-count   未读数（顶栏角标，必须声明在 :id 之前）
 *  - GET    /api/notifications/stats          概览（总数 / 未读 / 级别与分类分布）
 *  - POST   /api/notifications/:id/read       标记单条已读
 *  - POST   /api/notifications/read-all       全部已读（按团队范围）
 *  - DELETE /api/notifications/read           清空已读（必须声明在 :id 之前）
 *  - DELETE /api/notifications/:id            删除单条
 *  - POST   /api/notifications                手动补发通知（仅管理员，联调用）
 */
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  @Get('unread-count')
  unreadCount(@Query('teamId') teamId: number | undefined, @CurrentUser() user?: RequestUser) {
    // 团队归属只认 JWT：非管理员传 ?teamId= 无效；userId 用于隔离定向通知
    return this.service.unreadCount(tenantScope(user, teamId), user?.userId);
  }

  @Get('stats')
  stats(@Query('teamId') teamId: number | undefined, @CurrentUser() user?: RequestUser) {
    return this.service.stats(tenantScope(user, teamId), user?.userId);
  }

  @Get()
  list(@Query() query: NotificationQueryDto, @CurrentUser() user?: RequestUser) {
    return this.service.list({ ...query, teamId: tenantScope(user, query.teamId) }, user?.userId);
  }

  @Post('read-all')
  markAllRead(@Query('teamId') teamId: number | undefined, @CurrentUser() user?: RequestUser) {
    return this.service.markAllRead(tenantScope(user, teamId), user?.userId);
  }

  @Delete('read')
  clearRead(@Query('teamId') teamId: number | undefined, @CurrentUser() user?: RequestUser) {
    return this.service.clearRead(tenantScope(user, teamId), user?.userId);
  }

  @Post(':id/read')
  markRead(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.markRead(id, user);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.remove(id, user);
  }

  @Get('preferences')
  preferences(@CurrentUser() user?: RequestUser) {
    return this.service.getPreferences(user?.userId ?? 0);
  }

  @Put('preferences')
  setPreferences(
    @Body() body: { items?: { category: string; enabled: boolean }[] },
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.setPreferences(user?.userId ?? 0, body?.items || []);
  }

  @Roles('admin')
  @Post()
  create(@Body() dto: CreateNotificationDto, @CurrentUser() user?: RequestUser) {
    return this.service.push({ ...dto, teamId: dto.teamId ?? user?.teamId ?? undefined });
  }
}
