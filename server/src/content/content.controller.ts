import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ContentService } from './content.service';
import { ContentVariantService } from './content-variant.service';
import { BatchIdsDto } from '../common/dto/batch.dto';
import { ContentVersionQueryDto } from './dto/content-version.dto';
import {
  AutoDraftDto,
  CreateContentDto,
  CreateGenerationTaskDto,
  GenerateContentDto,
  GenerateVariantsDto,
  ReviewContentDto,
  ReviseContentDto,
  SaveVariantDto,
  SuggestAssetsDto,
  UpdateContentDto,
} from './dto/content.dto';
import { PageQueryDto } from '../common/pagination';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { Permissions } from '../auth/decorators/permissions.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { tenantScope } from '../auth/tenant';
import type { RequestUser } from '../auth/jwt.strategy';

/**
 * 创作台与审核接口：/api/contents/*
 *  - GET   /api/contents              内容列表（按审核状态筛选）
 *  - POST  /api/contents/generate     AI 生成初稿（渲染模板 → 调模型 → 待审核）
 *  - POST  /api/contents/:id/review   审核（校验修改率下限）
 *  - GET   /api/contents/generations  生成任务列表（视频 / 文本）
 *  - POST  /api/contents/generations  提交生成任务并入队
 */
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Permissions('create-content')
@Controller('contents')
export class ContentController {
  constructor(
    private readonly service: ContentService,
    private readonly variants: ContentVariantService,
  ) {}

  @Get('generations')
  listGenerations(
    @Query() query: PageQueryDto & { type?: string; status?: string; teamId?: number },
    @CurrentUser() user?: RequestUser,
  ) {
    // 团队归属只认 JWT：非管理员传 ?teamId= 也只会看到自己团队的生成任务
    return this.service.listGenerations({ ...query, teamId: tenantScope(user, query.teamId) });
  }

  @Post('generations')
  createGeneration(@Body() dto: CreateGenerationTaskDto, @CurrentUser() user?: RequestUser) {
    // 不能把任务挂到别人团队：写入的 teamId 同样以 JWT 为准
    return this.service.createGeneration(
      { ...dto, teamId: tenantScope(user, dto.teamId) ?? null },
      { userId: user?.userId, userName: user?.name },
    );
  }

  /** 重试失败 / 中断的生成任务（终态任务不会被队列自动重投） */
  @Post('generations/:id/retry')
  retryGeneration(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.retryGeneration(id, { userId: user?.userId, userName: user?.name }, user);
  }

  /** 主题一键成稿：主题进，正文 + 3 个候选标题 + 标签 + 配图建议出（落草稿） */
  @Post('auto-draft')
  autoDraft(@Body() dto: AutoDraftDto, @CurrentUser() user?: RequestUser) {
    return this.service.autoDraft(
      { ...dto, teamId: tenantScope(user, dto.teamId) ?? undefined },
      { userId: user?.userId, userName: user?.name },
      user,
    );
  }

  /** 对话式改稿：润色 / 扩写 / 缩写 / 自定义指令，一次返回 3 个候选标题 */
  @Post(':id/revise')
  revise(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ReviseContentDto,
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.revise(id, dto, { userId: user?.userId, userName: user?.name }, user);
  }

  /** 自动配图：按内容标签 / 标题 / 关键词检索素材库，返回带命中理由的候选 */
  @Post('asset-suggestions')
  suggestAssets(@Body() dto: SuggestAssetsDto, @CurrentUser() user?: RequestUser) {
    return this.service.suggestAssets({ ...dto, teamId: tenantScope(user, dto.teamId) }, user);
  }

  /** 文本内容 AI 配图：生成封面图 → 写入素材中心 → 挂到内容 assetIds */
  @Post(':id/ai-cover')
  aiCover(@Param('id', ParseIntPipe) id: number, @Body() body: any, @CurrentUser() user?: RequestUser) {
    return this.service.generateCover(id, body || {}, { userId: user?.userId, userName: user?.name }, user);
  }

  /** 多平台差异化版本：源内容 + 已有版本 + 平台规则 */
  @Get(':id/variants')
  listVariants(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.variants.overview(id, user);
  }

  /** 按目标平台批量 AI 改写：逐平台返回成功 / 跳过 / 失败明细 */
  @Post(':id/variants/generate')
  generateVariants(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: GenerateVariantsDto,
    @CurrentUser() user?: RequestUser,
  ) {
    return this.variants.generate(id, dto, { userId: user?.userId, userName: user?.name }, user);
  }

  /** 人工修订单个平台版本（保留 AI 原稿，过合规卡口） */
  @Patch(':id/variants/:platform')
  saveVariant(
    @Param('id', ParseIntPipe) id: number,
    @Param('platform') platform: string,
    @Body() dto: SaveVariantDto,
    @CurrentUser() user?: RequestUser,
  ) {
    return this.variants.save(id, platform, dto, { userId: user?.userId, userName: user?.name }, user);
  }

  /** 移除单个平台版本（此后该平台发布回退原稿） */
  @Delete(':id/variants/:platform')
  removeVariant(
    @Param('id', ParseIntPipe) id: number,
    @Param('platform') platform: string,
    @CurrentUser() user?: RequestUser,
  ) {
    return this.variants.remove(id, platform, { userId: user?.userId, userName: user?.name }, user);
  }

  @Post('generate')
  generate(@Body() dto: GenerateContentDto, @CurrentUser() user?: RequestUser) {
    return this.service.generate({ ...dto, teamId: tenantScope(user, dto.teamId) ?? null } as any, {
      userId: user?.userId,
      userName: user?.name,
    });
  }

  /** 渲染能力（数字人 / 批量混剪依赖 ffmpeg，TTS 需另外配置） */
  @Get('render/capabilities')
  renderCapabilities() {
    return this.service.renderCapabilities();
  }

  /** 即时混剪：同步返回成片并登记为素材（异步批量走 POST /api/contents/generations，type=mixcut） */
  @Post('render/mixcut')
  renderMixCut(@Body() body: any, @CurrentUser() user?: RequestUser) {
    return this.service.renderMixCutNow(body, user);
  }

  @Get('calendar')
  calendar(@Query() query: { month?: string }, @CurrentUser() user?: RequestUser) {
    // 内容日历：按团队 + 月份聚合排期内容
    return this.service.calendar({ month: query.month, teamId: tenantScope(user) });
  }

  @Get('conflicts')
  conflicts(@Query() query: { month?: string }, @CurrentUser() user?: RequestUser) {
    // 档期冲突：按团队 + 月份聚合冲突，供日历按天高亮
    return this.service.conflictsByMonth(query.month || '', tenantScope(user));
  }

  @Get('tags')
  tags(@Query() query: { teamId?: number }, @CurrentUser() user?: RequestUser) {
    // 统一标签体系：团队内容热门标签云
    return this.service.tagsCloud(tenantScope(user, query.teamId));
  }

  @Get()
  list(
    @Query() query: PageQueryDto & { reviewStatus?: string; teamId?: number },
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
  create(@Body() dto: CreateContentDto, @CurrentUser() user?: RequestUser) {
    return this.service.create(dto, { userId: user?.userId, userName: user?.name }, user);
  }

  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateContentDto, @CurrentUser() user?: RequestUser) {
    return this.service.update(id, dto, { userId: user?.userId, userName: user?.name }, user);
  }

  // 审核与创作分离：作者不能自审自发，仅审核员 / 管理员可执行审核动作
  @Roles('admin', 'reviewer')
  @Post(':id/review')
  review(@Param('id', ParseIntPipe) id: number, @Body() dto: ReviewContentDto, @CurrentUser() user?: RequestUser) {
    return this.service.review(id, dto, { userId: user?.userId, userName: user?.name }, user);
  }

  /** 版本历史：列表（按类型筛选） */
  @Get(':id/versions')
  listVersions(
    @Param('id', ParseIntPipe) id: number,
    @Query() query: ContentVersionQueryDto,
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.listVersions(id, query, user);
  }

  /** 版本历史：单条详情 */
  @Get(':id/versions/:vid')
  getVersion(
    @Param('id', ParseIntPipe) id: number,
    @Param('vid', ParseIntPipe) vid: number,
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.getVersion(id, vid, user);
  }

  /** 版本历史：恢复到当前内容（已通过审核的内容不可回退） */
  @Post(':id/versions/:vid/restore')
  restoreVersion(
    @Param('id', ParseIntPipe) id: number,
    @Param('vid', ParseIntPipe) vid: number,
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.restoreVersion(id, vid, { userId: user?.userId, userName: user?.name }, user);
  }

  /** 版本历史：删除某条快照 */
  @Delete(':id/versions/:vid')
  deleteVersion(
    @Param('id', ParseIntPipe) id: number,
    @Param('vid', ParseIntPipe) vid: number,
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.deleteVersion(id, vid, user);
  }

  /** 批量删除内容（逐条软删，单条失败返回明细） */
  @Post('batch')
  batchRemove(@Body() dto: BatchIdsDto, @CurrentUser() user?: RequestUser) {
    return this.service.batchRemove(dto.ids, { userId: user?.userId, userName: user?.name }, user);
  }

  /** 批量恢复（回收站 → 草稿） */
  @Post('batch/restore')
  batchRestore(@Body() dto: BatchIdsDto, @CurrentUser() user?: RequestUser) {
    return this.service.batchRestore(dto.ids, { userId: user?.userId, userName: user?.name }, user);
  }

  /** 批量彻底删除（不可撤销） */
  @Post('batch/purge')
  batchPurge(@Body() dto: BatchIdsDto, @CurrentUser() user?: RequestUser) {
    return this.service.batchPurge(dto.ids, { userId: user?.userId, userName: user?.name }, user);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.remove(id, { userId: user?.userId, userName: user?.name }, user);
  }

  /** 回收站恢复（仅已软删内容） */
  @Post(':id/restore')
  restore(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.restore(id, { userId: user?.userId, userName: user?.name }, user);
  }

  /** 彻底删除（仅回收站内内容，不可撤销） */
  @Delete(':id/permanent')
  purge(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.purge(id, { userId: user?.userId, userName: user?.name }, user);
  }
}
