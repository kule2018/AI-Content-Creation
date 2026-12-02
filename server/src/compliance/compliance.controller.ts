import { Body, Controller, Delete, Get, Param, ParseIntPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { SensitiveWordService } from './sensitive-word.service';
import { ComplianceRuleService } from './compliance-rule.service';
import { PlatformRuleService } from './platform-rule.service';
import { ConfigService } from './config.service';
import { MediaModerationService } from './media-moderation.service';
import { BulkWordDto, ScanTextDto } from './dto/compliance.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { Permissions } from '../auth/decorators/permissions.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { tenantScope } from '../auth/tenant';
import { PageQueryDto } from '../common/pagination';
import type { RequestUser } from '../auth/jwt.strategy';

/**
 * 合规接口：/api/compliance/*
 *  - GET  /api/compliance/sensitive-words       敏感词库
 *  - POST /api/compliance/sensitive-words       新增（admin）
 *  - PUT  /api/compliance/sensitive-words/:id   修改（admin）
 *  - DELETE /api/compliance/sensitive-words/:id 删除（admin）
 *  - GET  /api/compliance/rules                  风控阈值
 *  - POST /api/compliance/rules                  新增（admin）
 *  - PUT  /api/compliance/rules/:id              修改（admin）
 *  - POST /api/compliance/sensitive-words/bulk  批量导入（admin，每行 `词[,类别[,等级[,处置]]]`）
 *  - POST /api/compliance/scan                  发布前文本预检（单条 / 批量，可选打码）
 *  - GET  /api/compliance/platform-updates       平台规则更新
 *  - POST /api/compliance/platform-updates/refresh 订阅刷新（admin）
 */
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Permissions('compliance')
@Controller('compliance')
export class ComplianceController {
  constructor(
    private readonly words: SensitiveWordService,
    private readonly rules: ComplianceRuleService,
    private readonly platform: PlatformRuleService,
    private readonly config: ConfigService,
    private readonly media: MediaModerationService,
  ) {}

  /* ==================== 媒体审核（图片 / 视频 / 音频） ==================== */

  /** 媒体审核引擎可用性：哪些能力真的能跑（sharp / ffmpeg / OCR / 鉴黄接口 / ASR） */
  @Get('media/capabilities')
  mediaCapabilities() {
    return this.media.capabilities();
  }

  /** 审核结论分布（含引擎可用性），供合规看板展示 */
  @Get('media/stats')
  mediaStats(@Query('teamId') teamId: number | undefined, @CurrentUser() user?: RequestUser) {
    return this.media.stats(tenantScope(user, teamId));
  }

  /** 审核记录列表（可按素材 / 状态过滤） */
  @Get('media')
  mediaList(
    @Query() query: PageQueryDto & { assetId?: number; status?: string; teamId?: number },
    @CurrentUser() user?: RequestUser,
  ) {
    return this.media.list({ ...query, teamId: tenantScope(user, query.teamId) });
  }

  /**
   * 触发一次媒体审核（force=true 忽略缓存重跑）。
   * 未配置外部鉴黄 / OCR / ASR 时返回 unsupported 并给出原因，不会假装通过。
   */
  @Post('media/:assetId/review')
  mediaReview(
    @Param('assetId', ParseIntPipe) assetId: number,
    @Body() body: { frames?: number; force?: boolean },
    @CurrentUser() user?: RequestUser,
  ) {
    return this.media.review(assetId, {
      frames: body?.frames ? Number(body.frames) : undefined,
      force: !!body?.force,
      createdBy: user?.name,
    });
  }

  /** 最近一次审核结果 */
  @Get('media/:assetId')
  mediaLatest(@Param('assetId', ParseIntPipe) assetId: number) {
    return this.media.latest(assetId);
  }

  @Get('sensitive-words')
  wordsList(@Query('teamId') teamId: number | undefined, @CurrentUser() user?: RequestUser) {
    return this.words.list(tenantScope(user, teamId));
  }

  @Roles('admin')
  @Post('sensitive-words')
  wordCreate(@Body() dto: any, @CurrentUser() user?: RequestUser) {
    // 管理员不传 teamId → 平台通用词库；传了则落到指定团队
    return this.words.create({ ...dto, teamId: dto?.teamId ?? tenantScope(user) });
  }

  /** 批量导入：文本每行一个词，可选 `词,类别,等级,处置` */
  @Roles('admin')
  @Post('sensitive-words/bulk')
  wordBulkImport(@Body() dto: BulkWordDto, @CurrentUser() user?: RequestUser) {
    return this.words.bulkImport(dto, tenantScope(user, dto.teamId));
  }

  /**
   * 发布前文本预检。
   * 传入 text 返回单条结果；传入 texts 返回按顺序排列的结果数组。
   */
  @Post('scan')
  async scan(@Body() dto: ScanTextDto, @CurrentUser() user?: RequestUser) {
    const teamId = tenantScope(user, dto.teamId);
    if (Array.isArray(dto.texts) && dto.texts.length) {
      const results = await Promise.all(dto.texts.map((t) => this.words.scan(t, { mask: dto.mask, teamId })));
      return {
        results,
        summary: {
          total: results.length,
          blocked: results.filter((r) => r.action === 'block').length,
          review: results.filter((r) => r.action === 'review' || r.action === 'mask').length,
          passed: results.filter((r) => r.action === 'pass').length,
        },
      };
    }
    return this.words.scan(dto.text || '', { mask: dto.mask, teamId });
  }

  @Roles('admin')
  @Put('sensitive-words/:id')
  wordUpdate(@Param('id', ParseIntPipe) id: number, @Body() dto: any) {
    return this.words.update(id, dto);
  }

  @Roles('admin')
  @Delete('sensitive-words/:id')
  wordRemove(@Param('id', ParseIntPipe) id: number) {
    return this.words.remove(id);
  }

  @Get('rules')
  rulesList() {
    return this.rules.list();
  }

  @Roles('admin')
  @Post('rules')
  ruleCreate(@Body() dto: any) {
    return this.rules.create(dto);
  }

  @Roles('admin')
  @Put('rules/:id')
  ruleUpdate(@Param('id', ParseIntPipe) id: number, @Body() dto: any) {
    return this.rules.update(id, dto);
  }

  /** 公告源配置与最近同步结果（线上排障用：未配置时不会写入示例公告） */
  @Get('platform-updates/status')
  platformUpdatesStatus() {
    return this.platform.status();
  }

  @Get('platform-updates')
  platformUpdates(@Query('platform') platform?: string) {
    return this.platform.list().then((rows) => (platform ? rows.filter((r) => r.platform === platform) : rows));
  }

  @Roles('admin')
  @Post('platform-updates/refresh')
  platformRefresh() {
    return this.platform.refresh();
  }

  /** 读取系统配置（如 AI 标识开关） */
  @Get('config/:key')
  getConfig(@Param('key') key: string) {
    return this.config.get(key);
  }

  /** 写入系统配置（admin） */
  @Roles('admin')
  @Put('config/:key')
  setConfig(@Param('key') key: string, @Body() dto: any) {
    return this.config.set(key, dto.value, dto.description);
  }
}
