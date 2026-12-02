import { Controller, Get, ParseIntPipe, Query, UseGuards } from '@nestjs/common';
import { AnalyticsService } from './analytics.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { Permissions } from '../auth/decorators/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { tenantScope } from '../auth/tenant';
import type { RequestUser } from '../auth/jwt.strategy';

/**
 * 数据复盘接口：/api/analytics/*
 *  - GET /api/analytics/overview  运营驾驶舱（概览 + 漏斗 + 平台对比 + 账号健康）
 *  - GET /api/analytics/trend     按天趋势（发布 / 互动 / 线索）
 *  - GET /api/analytics/by-account 按账号发布明细
 */
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Permissions('analytics')
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly service: AnalyticsService) {}

  // 获客角色只有 analytics-funnel 权限，但漏斗页数据来自 overview（方法级覆盖类上的 analytics）
  @Permissions('analytics', 'analytics-funnel')
  @Get('overview')
  overview(@Query('teamId') teamId?: string, @CurrentUser() user?: RequestUser) {
    return this.service.overview(tenantScope(user, teamId));
  }

  @Get('trend')
  trend(
    @Query('range', ParseIntPipe) range: number = 30,
    @Query('teamId') teamId?: string,
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.trend(range, tenantScope(user, teamId));
  }

  @Get('by-account')
  byAccount(
    @Query('range', ParseIntPipe) range: number = 30,
    @Query('teamId') teamId?: string,
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.byAccount(range, tenantScope(user, teamId));
  }

  /** 导出 CSV / JSON（T17）：必须同样按团队过滤，不能导出全平台数据 */
  @Get('export')
  exportAnalytics(@Query('format') format: 'csv' | 'json' = 'csv', @CurrentUser() user?: RequestUser) {
    return this.service.export(format, tenantScope(user));
  }

  /** 归因报表：线索全链路来源 */
  @Get('attribution')
  attribution(
    @Query('days', ParseIntPipe) days: number = 30,
    @Query('teamId') teamId?: string,
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.attribution(tenantScope(user, teamId), days);
  }

  /** 内容数据回流：按内容聚合发布结果（播放 / 互动 / 线索 + 选题维度复盘） */
  @Get('content-performance')
  contentPerformance(
    @Query('days', ParseIntPipe) days: number = 30,
    @Query('teamId') teamId?: string,
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.contentPerformance(tenantScope(user, teamId), days);
  }

  /** 多平台版本效果复盘：对比「平台版本」与「原稿」的发布与互动表现 */
  @Get('variant-performance')
  variantPerformance(@Query('days') days?: string, @Query('teamId') teamId?: string, @CurrentUser() user?: RequestUser) {
    return this.service.variantPerformance(tenantScope(user, teamId), Number(days) || 30);
  }

  /** 内容数据回流导出（CSV / JSON） */
  @Get('content-performance/export')
  contentPerformanceExport(
    @Query('format') format: 'csv' | 'json' = 'csv',
    @Query('days', ParseIntPipe) days: number = 30,
    @Query('teamId') teamId?: string,
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.contentPerformanceExport(format, tenantScope(user, teamId), days);
  }
}
