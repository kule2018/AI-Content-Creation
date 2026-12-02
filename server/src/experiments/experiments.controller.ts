import { Body, Controller, Delete, Get, Param, ParseIntPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { Permissions } from '../auth/decorators/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { RequestUser } from '../auth/jwt.strategy';
import { ExperimentsService } from './experiments.service';
import { CreateExperimentDto, ExperimentQueryDto, UpdateExperimentDto } from './dto/experiment.dto';
import { tenantScope } from '../auth/tenant';

/**
 * A/B 实验接口：/api/experiments/*
 *  - GET    /api/experiments              列表
 *  - GET    /api/experiments/assign        分流（按 key + entityId 命中变体）
 *  - GET    /api/experiments/:id           详情（含变体）
 *  - POST   /api/experiments              新建（含变体，流量占比之和须为 100）
 *  - PUT    /api/experiments/:id           更新（名称 / 状态）
 *  - POST   /api/experiments/:id/track     上报指标（exposure / conversion）
 *  - GET    /api/experiments/:id/metrics   指标汇总
 *  - DELETE /api/experiments/:id           删除
 *
 * 路由顺序：静态 assign 必须声明在 :id 之前。
 */
// A/B 实验属于获客链路（前端 engagement-experiments），与客服角色的 engagement 权限对齐
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Permissions('engagement')
@Controller('experiments')
export class ExperimentsController {
  constructor(private readonly service: ExperimentsService) {}

  @Get()
  list(@Query() query: ExperimentQueryDto, @CurrentUser() user?: RequestUser) {
    return this.service.list({ ...query, teamId: tenantScope(user, query.teamId) });
  }

  @Get('assign')
  assign(@Query() q: { key: string; entityId: string; teamId?: number }, @CurrentUser() user?: RequestUser) {
    return this.service.assign(q.key, q.entityId, tenantScope(user, q.teamId));
  }

  @Get(':id')
  detail(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.detail(id, user);
  }

  @Post()
  create(@Body() dto: CreateExperimentDto, @CurrentUser() user?: RequestUser) {
    return this.service.create({ ...dto, teamId: dto.teamId ?? tenantScope(user) }, user);
  }

  @Put(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateExperimentDto,
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.update(id, dto, { userId: user?.userId, userName: user?.name }, user);
  }

  @Post(':id/track')
  track(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { variantKey: string; metric: 'exposure' | 'conversion' | 'lead'; count?: number },
  ) {
    return this.service.track(id, body.variantKey, body.metric, body.count || 1);
  }

  @Get(':id/metrics')
  metrics(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.metrics(id, user);
  }

  @Get(':id/acquisition')
  acquisition(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.acquisitionReport(id, user);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.remove(id, { userId: user?.userId, userName: user?.name }, user);
  }
}
