import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Put, UseGuards } from '@nestjs/common';
import { BUILTIN_PLATFORM_CODES, PlatformsService } from './platforms.service';
import { PlatformIngestService } from './platform-ingest.service';
import { PlatformAppService } from '../common/platform-app.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { Permissions } from '../auth/decorators/permissions.decorator';

/**
 * 平台配置（发布器注册表视图 + 自定义平台 + 开放平台应用凭证）。
 *  - GET    /api/platforms            列表（内置 + 自定义，含是否已配置应用）
 *  - POST   /api/platforms            新增自定义平台（admin）
 *  - PATCH  /api/platforms/:code      编辑自定义平台（admin）
 *  - DELETE /api/platforms/:code      删除自定义平台（admin）
 *  - GET    /api/platforms/apps       内置平台开放平台应用配置（appSecret 脱敏）
 *  - PUT    /api/platforms/apps/:platform 保存应用配置（admin，appSecret 加密落库）
 *
 * 发布器、账号授权、数据回填都读这里的配置，未配置时发布会明确转人工而不是假成功。
 */
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Permissions('accounts')
@Controller('platforms')
export class PlatformsController {
  constructor(
    private readonly service: PlatformsService,
    private readonly apps: PlatformAppService,
    private readonly ingest: PlatformIngestService,
  ) {}

  @Get()
  list() {
    return this.service.list();
  }

  /** 应用配置列表（必须先于 :code 相关路由声明，避免被动态段吃掉） */
  @Get('apps')
  listApps() {
    return this.apps.list(BUILTIN_PLATFORM_CODES);
  }

  @Roles('admin')
  @Put('apps/:platform')
  saveApp(@Param('platform') platform: string, @Body() dto: any) {
    if (!BUILTIN_PLATFORM_CODES.includes(platform)) {
      throw new BadRequestException('仅内置平台支持在此配置，自定义平台请在平台编辑中维护发布接口');
    }
    return this.apps.save(platform, dto || {});
  }

  @Roles('admin')
  @Post()
  create(@Body() dto: any) {
    return this.service.create(dto);
  }

  @Roles('admin')
  @Patch(':code')
  update(@Param('code') code: string, @Body() dto: any) {
    return this.service.update(code, dto);
  }

  @Roles('admin')
  @Delete(':code')
  remove(@Param('code') code: string) {
    return this.service.remove(code);
  }

  /** 自定义平台「评论采集」：从 commentFeedUrl 拉取并按账号入库（去重） */
  @Roles('admin')
  @Post(':code/pull-comments')
  pullComments(@Param('code') code: string, @Body() dto: { accountId?: number }) {
    return this.ingest.pullComments(code, dto?.accountId);
  }

  /** 自定义平台「私信收件」：从 dmFeedUrl 拉取会话并按账号入库（去重） */
  @Roles('admin')
  @Post(':code/pull-dms')
  pullDMs(@Param('code') code: string, @Body() dto: { accountId?: number }) {
    return this.ingest.pullDMs(code, dto?.accountId);
  }
}
