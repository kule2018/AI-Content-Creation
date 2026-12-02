import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { OpsService } from './ops.service';
import { AiBreakdownDto, BatchStatusDto, CreateOpsTaskDto, UpdateOpsTaskDto } from './dto/ops-task.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { Permissions } from '../auth/decorators/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { tenantScope } from '../auth/tenant';
import type { RequestUser } from '../auth/jwt.strategy';

/**
 * 内容生产协作台接口：/api/ops/tasks/*
 *  - GET    /stats            看板统计
 *  - GET    /                 任务列表（分页 / 状态 / 负责人 / 逾期筛选）
 *  - POST   /                 新建任务（创作台可带 sourceType + sourceId 一键建单）
 *  - POST   /ai-breakdown     AI 把运营目标拆成多条任务
 *  - POST   /batch/status     批量状态流转
 *  - PATCH  /:id              编辑 / 状态流转
 *  - DELETE /:id              删除
 */
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Permissions('ops')
@Controller('ops/tasks')
export class OpsController {
  constructor(private readonly service: OpsService) {}

  @Get('stats')
  stats(@Query('teamId') teamId?: string, @CurrentUser() user?: RequestUser) {
    return this.service.stats(tenantScope(user, teamId), user);
  }

  @Get()
  list(@Query() query: any, @CurrentUser() user?: RequestUser) {
    return this.service.list({ ...query, teamId: tenantScope(user, query.teamId) }, user);
  }

  @Post('ai-breakdown')
  aiBreakdown(@Body() dto: AiBreakdownDto, @CurrentUser() user?: RequestUser) {
    return this.service.aiBreakdown(
      { ...dto, teamId: tenantScope(user, dto.teamId) },
      { userId: user?.userId, userName: user?.name },
      user,
    );
  }

  @Post('batch/status')
  batchStatus(@Body() dto: BatchStatusDto, @CurrentUser() user?: RequestUser) {
    return this.service.batchStatus(dto.ids, dto.status, { userId: user?.userId, userName: user?.name }, user);
  }

  @Post()
  create(@Body() dto: CreateOpsTaskDto, @CurrentUser() user?: RequestUser) {
    return this.service.create(dto, { userId: user?.userId, userName: user?.name }, user);
  }

  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateOpsTaskDto,
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.update(id, dto, { userId: user?.userId, userName: user?.name }, user);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.remove(id, { userId: user?.userId, userName: user?.name }, user);
  }
}
