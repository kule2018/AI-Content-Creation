import { Body, Controller, Get, Headers, Post, UnauthorizedException, UseGuards } from '@nestjs/common';
import { MonitoringService, type HeartbeatDto } from './monitoring.service';
import { Public } from '../auth/decorators/public.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { Permissions } from '../auth/decorators/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { RequestUser } from '../auth/jwt.strategy';

/**
 * 监控接口：/api/monitoring/*
 *  - POST /api/monitoring/heartbeat  Worker 心跳（内部网络调用，免鉴权）
 *  - GET  /api/monitoring/overview   运维总览（队列 / 发布 / 账号 / 获客 / Worker / 限流 / 告警）
 *  - GET  /api/monitoring/workers    Worker 实例列表
 */
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Permissions('settings')
@Controller('monitoring')
export class MonitoringController {
  constructor(private readonly service: MonitoringService) {}

  /**
   * Worker 心跳。经 Nginx 的 /api 反代对公网可见，因此配置 WORKER_HEARTBEAT_TOKEN 后
   * 必须带 `x-heartbeat-token` 才能上报，避免外部刷写 / 伪造 Worker 在线状态。
   * 未配置时保持兼容（进程内 Worker 直接调用 service，不走该接口）。
   */
  @Public()
  @Post('heartbeat')
  heartbeat(@Body() dto: HeartbeatDto, @Headers('x-heartbeat-token') token?: string) {
    const expected = String(process.env.WORKER_HEARTBEAT_TOKEN || '');
    if (expected && token !== expected) throw new UnauthorizedException('心跳令牌无效');
    return this.service.heartbeat(dto);
  }

  /** 工作台所有人可见：方法级权限覆盖类上的 settings（否则非管理员进首页即 403） */
  @Permissions('dashboard')
  @Get('overview')
  overview(@CurrentUser() user?: RequestUser) {
    // 必须传 user：非管理员只能看本团队聚合，不能因为「首页可访问」而看到全平台数据
    return this.service.overview(user);
  }

  @Get('workers')
  workers() {
    return this.service.listWorkers();
  }
}
