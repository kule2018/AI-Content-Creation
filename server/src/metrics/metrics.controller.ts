import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { MetricsService } from './metrics.service';
import { MetricQueryDto, MetricSummaryQueryDto, SyncMetricsDto } from './dto/metrics.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { Permissions } from '../auth/decorators/permissions.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { tenantScope } from '../auth/tenant';
import type { RequestUser } from '../auth/jwt.strategy';

/**
 * 数据回填接口：/api/metrics/*
 *  - GET  /api/metrics/summary       区间汇总（播放 / 互动 / 互动率 / 分平台）
 *  - GET  /api/metrics               指标列表（平台 / 账号 / 数据新鲜度）
 *  - GET  /api/metrics/task/:taskId  单任务最新指标
 *  - POST /api/metrics/sync          触发回填（按任务 / 天数 / 上限，逐任务返回失败原因）
 */
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Permissions('analytics')
@Controller('metrics')
export class MetricsController {
  constructor(private readonly service: MetricsService) {}

  @Get('summary')
  summary(@Query() query: MetricSummaryQueryDto, @CurrentUser() user?: RequestUser) {
    // 团队归属只认 JWT，非管理员传 ?teamId= 无效
    return this.service.summary({ ...query, teamId: tenantScope(user, query.teamId) });
  }

  @Get('task/:taskId')
  byTask(@Param('taskId', ParseIntPipe) taskId: number, @CurrentUser() user?: RequestUser) {
    return this.service.byTask(taskId, user);
  }

  @Roles('admin', 'operator')
  @Post('sync')
  sync(@Body() dto: SyncMetricsDto, @CurrentUser() user?: RequestUser) {
    // 团队归属只认 JWT：非管理员传别的 teamId 只会被收敛回自己团队
    return this.service.sync(
      { ...dto, teamId: tenantScope(user, dto.teamId) },
      { userId: user?.userId, userName: user?.name },
    );
  }

  @Get()
  list(@Query() query: MetricQueryDto, @CurrentUser() user?: RequestUser) {
    return this.service.list({ ...query, teamId: tenantScope(user, query.teamId) });
  }
}
