import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { Permissions } from '../auth/decorators/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { RequestUser } from '../auth/jwt.strategy';
import { TopicsService } from './topics.service';
import { CreateTrendingTopicDto, TrendingTopicQueryDto, UpdateTrendingTopicDto } from './dto/topic.dto';
import { tenantScope } from '../auth/tenant';

/**
 * 选题热点接口：/api/topics/*
 *  - GET    /api/topics                 列表（按平台 / 状态 / 关键字筛选，按热度倒序）
 *  - GET    /api/topics/hot              热门选题灵感 Top N（active + 未过期）
 *  - POST   /api/topics/import-from-rules 从平台规则更新导入为选题
 *  - POST   /api/topics                 新建
 *  - PUT    /api/topics/:id              更新
 *  - DELETE /api/topics/:id              删除
 *
 * 路由顺序：静态 hot / import-from-rules 必须声明在 :id 之前。
 */
// 选题库属于创作链路（前端 create-topics），与运营角色的 create 前缀对齐
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Permissions('create')
@Controller('topics')
export class TopicsController {
  constructor(private readonly service: TopicsService) {}

  @Get()
  list(@Query() query: TrendingTopicQueryDto, @CurrentUser() user?: RequestUser) {
    return this.service.list({ ...query, teamId: tenantScope(user, query.teamId) });
  }

  @Get('hot')
  hot(@Query() query: { teamId?: number; limit?: number }, @CurrentUser() user?: RequestUser) {
    return this.service.hotList(tenantScope(user, query.teamId), Number(query.limit) || 20);
  }

  @Post('import-from-rules')
  importFromRules(
    @Query() query: { teamId?: number; platform?: string; limit?: number },
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.importFromRules(tenantScope(user, query.teamId), query.platform, Number(query.limit) || 50);
  }

  /** 前端「抓取热点选题」入口：body 传 platform / days / limit */
  @Post('import')
  importHot(
    @Body() dto: { platform?: string; days?: number; limit?: number },
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.importHot(dto, tenantScope(user));
  }

  @Post()
  create(@Body() dto: CreateTrendingTopicDto, @CurrentUser() user?: RequestUser) {
    return this.service.create({ ...dto, teamId: dto.teamId ?? tenantScope(user) }, {
      userId: user?.userId,
      userName: user?.name,
    });
  }

  @Get(':id')
  detail(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.detail(id, user);
  }

  @Put(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTrendingTopicDto,
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.update(id, dto, { userId: user?.userId, userName: user?.name }, user);
  }

  /** 兼容前端 PATCH 语义（与 PUT 等价） */
  @Patch(':id')
  patch(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTrendingTopicDto,
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.update(id, dto, { userId: user?.userId, userName: user?.name }, user);
  }

  /** 采纳选题 → 生成内容草稿进入创作台 */
  @Post(':id/adopt')
  adopt(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.adopt(id, { userId: user?.userId, userName: user?.name }, user);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.remove(id, { userId: user?.userId, userName: user?.name }, user);
  }
}
