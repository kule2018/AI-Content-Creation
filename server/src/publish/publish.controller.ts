import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { PublishService } from './publish.service';
import {
  BatchRetryDto,
  CreatePublishTaskDto,
  PublishFromContentDto,
  UpdatePublishTaskDto,
} from './dto/publish.dto';
import { PageQueryDto } from '../common/pagination';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { Permissions } from '../auth/decorators/permissions.decorator';
import { tenantScope } from '../auth/tenant';
import type { RequestUser } from '../auth/jwt.strategy';

/**
 * 发布任务接口：/api/publish/*
 *  - GET   /api/publish          列表（状态 / 平台 / 账号筛选）
 *  - GET   /api/publish/stats    统计（状态分布 + 队列积压 + 已接入平台）
 *  - POST  /api/publish          创建并排期（含时间随机化）
 *  - POST  /api/publish/from-content 内容库一键发布（一条内容 × 多账号）
 *  - POST  /api/publish/:id/retry   重试
 *  - POST  /api/publish/retry       批量重试
 *  - POST  /api/publish/:id/cancel  取消
 *
 * 多租户约定：列表按 JWT 团队收敛，详情与所有写操作在 Service 层做归属校验。
 */
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Permissions('publish')
@Controller('publish')
export class PublishController {
  constructor(private readonly service: PublishService) {}

  @Get('stats')
  stats(@CurrentUser() user?: RequestUser) {
    return this.service.stats(user);
  }

  @Get('rate-limits')
  rateLimits() {
    return this.service.rateLimits();
  }

  @Get()
  list(
    @Query() query: PageQueryDto & { status?: string; platform?: string; accountId?: number; teamId?: number },
    @CurrentUser() user?: RequestUser,
  ) {
    // 团队归属只认 JWT，非管理员传 ?teamId= 无效
    return this.service.list({ ...query, teamId: tenantScope(user, query.teamId) });
  }

  @Get(':id')
  detail(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.detail(id, user);
  }

  @Post()
  create(@Body() dto: CreatePublishTaskDto, @CurrentUser() user?: RequestUser) {
    return this.service.create(dto, { userId: user?.userId, userName: user?.name }, user);
  }

  /** 内容库一键发布：审核通过的内容分发到一个或多个账号 */
  @Post('from-content')
  createFromContent(@Body() dto: PublishFromContentDto, @CurrentUser() user?: RequestUser) {
    return this.service.createFromContent(dto, { userId: user?.userId, userName: user?.name }, user);
  }

  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdatePublishTaskDto,
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.update(id, dto, { userId: user?.userId, userName: user?.name }, user);
  }

  @Post('retry')
  batchRetry(@Body() dto: BatchRetryDto, @CurrentUser() user?: RequestUser) {
    return this.service.batchRetry(dto, { userId: user?.userId, userName: user?.name }, user);
  }

  @Post(':id/retry')
  retry(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.retry(id, { userId: user?.userId, userName: user?.name }, user);
  }

  @Post(':id/cancel')
  cancel(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.cancel(id, { userId: user?.userId, userName: user?.name }, user);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.cancel(id, { userId: user?.userId, userName: user?.name }, user);
  }
}
