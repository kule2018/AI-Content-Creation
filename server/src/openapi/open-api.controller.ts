import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { RequestUser } from '../auth/jwt.strategy';
import { ApiKeyGuard } from './guards/api-key.guard';
import { OpenApiService } from './open-api.service';
import { ContentService } from '../content/content.service';
import { EngagementService } from '../engagement/engagement.service';
import { tenantScope } from '../auth/tenant';

/**
 * 开放 API 入口（根路径，按全路径区分）：
 *  - 管理（需登录）：/api/open-api/keys、/api/open-api/webhooks
 *  - 开放（API Key 鉴权）：/api/open/contents
 *
 * 开放端点从 `req.apiKey` 取团队归属与权限范围，不信任请求体里的 teamId，防止越权。
 */
@Controller()
export class OpenApiController {
  constructor(
    private readonly openApi: OpenApiService,
    private readonly content: ContentService,
    private readonly engagement: EngagementService,
  ) {}

  /* ===================== 管理：API 密钥 ===================== */

  // 密钥 / Webhook 属系统级配置（前端「系统设置 → 开放 API」仅管理员可见），后端同步收口
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @Get('open-api/keys')
  listKeys(@Query('teamId') teamId?: number, @CurrentUser() user?: RequestUser) {
    return this.openApi.listKeys(tenantScope(user, teamId));
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @Post('open-api/keys')
  createKey(@Body() body: any, @CurrentUser() user?: RequestUser) {
    return this.openApi.createKey(
      {
        name: body?.name || 'default',
        teamId: body?.teamId ?? user?.teamId ?? undefined,
        scopes: body?.scopes,
        expiresAt: body?.expiresAt,
      },
      { userId: user?.userId, userName: user?.name },
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @Delete('open-api/keys/:id')
  revokeKey(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.openApi.revokeKey(id, tenantScope(user));
  }

  /* ===================== 管理：Webhook ===================== */

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @Get('open-api/webhooks')
  listWebhooks(@Query('teamId') teamId?: number, @CurrentUser() user?: RequestUser) {
    return this.openApi.listWebhooks(tenantScope(user, teamId));
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @Post('open-api/webhooks')
  createWebhook(@Body() body: any, @CurrentUser() user?: RequestUser) {
    return this.openApi.createWebhook(
      { url: body?.url, events: body?.events, teamId: body?.teamId ?? user?.teamId ?? undefined },
      { userId: user?.userId, userName: user?.name },
    );
  }

  @UseGuards(JwtAuthGuard)
  @Delete('open-api/webhooks/:id')
  removeWebhook(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.openApi.removeWebhook(id, tenantScope(user));
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @Post('open-api/webhooks/:id/test')
  testWebhook(@Param('id', ParseIntPipe) id: number) {
    return this.openApi.testWebhook(id);
  }

  /* ===================== 开放端点（API Key 鉴权） ===================== */

  @UseGuards(ApiKeyGuard)
  @Post('open/contents')
  createContent(@Req() req: any, @Body() body: any) {
    const apiKey = req.apiKey as { teamId: number | null; scopes: string[] };
    if (!apiKey?.scopes?.includes('content:write')) {
      throw new ForbiddenException('API Key 缺少 content:write 权限');
    }
    return this.content.create(
      { ...body, teamId: apiKey.teamId ?? undefined },
      { userName: 'open-api' },
    );
  }

  @UseGuards(ApiKeyGuard)
  @Get('open/contents')
  listContents(@Req() req: any, @Query() query: any) {
    const apiKey = req.apiKey as { teamId: number | null; scopes: string[] };
    if (!apiKey?.scopes?.includes('content:read')) {
      throw new ForbiddenException('API Key 缺少 content:read 权限');
    }
    return this.content.list({ ...query, teamId: apiKey.teamId ?? query.teamId });
  }

  /* ===================== 开放端点：线索（获客） ===================== */

  @UseGuards(ApiKeyGuard)
  @Post('open/leads')
  createLeadOpen(@Req() req: any, @Body() body: any) {
    const apiKey = req.apiKey as { teamId: number | null; scopes: string[] };
    if (!apiKey?.scopes?.includes('lead:write')) {
      throw new ForbiddenException('API Key 缺少 lead:write 权限');
    }
    return this.engagement.createLead(
      { ...body, teamId: apiKey.teamId ?? undefined },
      { userName: 'open-api' },
    );
  }

  @UseGuards(ApiKeyGuard)
  @Get('open/leads')
  listLeadsOpen(@Req() req: any, @Query() query: any) {
    const apiKey = req.apiKey as { teamId: number | null; scopes: string[] };
    if (!apiKey?.scopes?.includes('lead:read')) {
      throw new ForbiddenException('API Key 缺少 lead:read 权限');
    }
    return this.engagement.listLeads({ ...query, teamId: apiKey.teamId ?? query.teamId });
  }
}
