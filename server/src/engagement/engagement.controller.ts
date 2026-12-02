import { Body, Controller, Delete, Get, NotFoundException, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { EngagementService } from './engagement.service';
import {
  AssignSessionDto,
  AutoAssignLeadsDto,
  BatchIngestDto,
  BulkAssignLeadsDto,
  CreateChannelCostDto,
  CreateLeadActivityDto,
  CreateLeadDto,
  CreateRuleDto,
  CreateSessionDto,
  ImportLeadsDto,
  IngestCommentDto,
  MergeContactsDto,
  ReplyCommentDto,
  SendMessageDto,
  UpdateContactDto,
  UpdateLeadDto,
  UpdateRuleDto,
} from './dto/engagement.dto';
import { PageQueryDto } from '../common/pagination';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { Permissions } from '../auth/decorators/permissions.decorator';
import { tenantScope } from '../auth/tenant';
import { PublicRateLimitGuard } from '../common/guards/public-rate-limit.guard';
import type { RequestUser } from '../auth/jwt.strategy';

/**
 * 智能获客接口：/api/engagement/*
 *
 * 评论闭环：
 *   POST /api/engagement/comments            采集单条
 *   POST /api/engagement/comments/batch      批量采集
 *   POST /api/engagement/comments/analyze-all 批量意图识别 + 决策
 *   POST /api/engagement/comments/:id/analyze
 *   POST /api/engagement/comments/:id/reply
 *   POST /api/engagement/comments/:id/escalate 转人工
 * 私信：
 *   GET  /api/engagement/sessions
 *   GET  /api/engagement/sessions/:id/messages
 *   POST /api/engagement/sessions/:id/messages
 *   PATCH /api/engagement/sessions/:id
 * 线索：
 *   GET/POST /api/engagement/leads、PATCH /api/engagement/leads/:id
 *   POST /api/engagement/leads/from-session/:sessionId
 * 规则与统计：
 *   GET/POST /api/engagement/rules、PATCH /api/engagement/rules/:id
 *   GET /api/engagement/funnel、/api/engagement/frequency/:accountId
 */
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Permissions('engagement')
@Controller('engagement')
export class EngagementController {
  constructor(private readonly service: EngagementService) {}

  /* ---------- 统计 ---------- */

  @Get('funnel')
  funnel(@CurrentUser() user?: RequestUser) {
    return this.service.funnel(tenantScope(user));
  }

  @Get('frequency/:accountId')
  frequency(@Param('accountId', ParseIntPipe) accountId: number) {
    return this.service.frequencyStatus(accountId);
  }

  /* ---------- 评论 ---------- */

  @Get('comments')
  listComments(
    @Query() query: PageQueryDto & { intent?: string; riskLevel?: string; decision?: string; replied?: boolean },
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.listComments({ ...query, teamId: tenantScope(user) });
  }

  @Post('comments')
  ingest(@Body() dto: IngestCommentDto) {
    return this.service.ingest(dto);
  }

  @Post('comments/batch')
  batchIngest(@Body() dto: BatchIngestDto) {
    return this.service.batchIngest(dto);
  }

  @Post('comments/analyze-all')
  analyzeAll(@Query('limit') limit?: string) {
    return this.service.analyzePending(limit ? Number(limit) : 50);
  }

  @Post('comments/:id/analyze')
  analyze(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.analyze(id, user);
  }

  @Post('comments/:id/reply')
  reply(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ReplyCommentDto,
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.reply(id, dto, { userId: user?.userId, userName: user?.name }, user);
  }

  @Post('comments/:id/escalate')
  escalate(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { note?: string },
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.escalate(id, body?.note, { userId: user?.userId, userName: user?.name }, user);
  }

  /* ---------- 私信 ---------- */

  @Get('sessions')
  listSessions(@Query() query: PageQueryDto & { status?: string; platform?: string }, @CurrentUser() user?: RequestUser) {
    return this.service.listSessions({ ...query, teamId: tenantScope(user) });
  }

  @Post('sessions')
  createSession(@Body() dto: CreateSessionDto) {
    return this.service.createSession(dto);
  }

  @Get('sessions/:id/messages')
  listMessages(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.listMessages(id, user);
  }

  @Post('sessions/:id/messages')
  sendMessage(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SendMessageDto,
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.sendMessage(id, dto, { userId: user?.userId, userName: user?.name }, user);
  }

  @Patch('sessions/:id')
  assignSession(@Param('id', ParseIntPipe) id: number, @Body() dto: AssignSessionDto, @CurrentUser() user?: RequestUser) {
    return this.service.assignSession(id, dto, user);
  }

  /* ---------- 线索 ---------- */

  @Get('leads')
  listLeads(
    @Query() query: PageQueryDto & { contactStatus?: string; sourcePlatform?: string },
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.listLeads({ ...query, teamId: tenantScope(user) });
  }

  @Post('leads')
  createLead(@Body() dto: CreateLeadDto, @CurrentUser() user?: RequestUser) {
    return this.service.createLead(dto, { userId: user?.userId, userName: user?.name });
  }

  @Post('leads/from-session/:sessionId')
  convertFromSession(@Param('sessionId', ParseIntPipe) sessionId: number, @CurrentUser() user?: RequestUser) {
    return this.service.convertFromSession(sessionId, { userId: user?.userId, userName: user?.name }, user);
  }

  /* ---------- 线索导入 / 导出 ---------- */

  @Get('leads/export')
  exportLeads(@CurrentUser() user?: RequestUser) {
    return this.service.exportLeadsCsv(tenantScope(user));
  }

  @Post('leads/import')
  importLeads(@Body() dto: ImportLeadsDto, @CurrentUser() user?: RequestUser) {
    return this.service.importLeads(dto, { userId: user?.userId, userName: user?.name }, user);
  }

  /* ---------- 线索跟进闭环 ---------- */

  @Get('leads/stats')
  leadStats(@CurrentUser() user?: RequestUser) {
    return this.service.leadStats(tenantScope(user));
  }

  @Get('leads/follow-ups')
  followUps(@Query('days') days?: string, @CurrentUser() user?: RequestUser) {
    return this.service.followUps(tenantScope(user), days ? Number(days) : 0);
  }

  @Post('leads/bulk-assign')
  bulkAssign(@Body() dto: BulkAssignLeadsDto, @CurrentUser() user?: RequestUser) {
    return this.service.bulkAssignLeads(dto, { userId: user?.userId, userName: user?.name }, user);
  }

  @Post('leads/auto-assign')
  autoAssign(@Body() dto: AutoAssignLeadsDto, @CurrentUser() user?: RequestUser) {
    return this.service.autoAssignLeads(dto, { userId: user?.userId, userName: user?.name }, user);
  }

  @Get('leads/:id/activities')
  listActivities(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.listLeadActivities(id, user);
  }

  @Post('leads/:id/activities')
  addActivity(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateLeadActivityDto,
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.addLeadActivity(id, dto, { userId: user?.userId, userName: user?.name }, user);
  }

  @Post('leads/:id/claim')
  claim(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.claimLead(id, { userId: user?.userId, userName: user?.name }, user);
  }

  @Post('leads/:id/release')
  release(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.releaseLead(id, { userId: user?.userId, userName: user?.name }, user);
  }

  @Patch('leads/:id')
  updateLead(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateLeadDto, @CurrentUser() user?: RequestUser) {
    return this.service.updateLead(id, dto, { userId: user?.userId, userName: user?.name }, user);
  }

  /* ---------- 客户主数据 / 客户 360 ---------- */

  @Get('contacts')
  listContacts(@Query() query: PageQueryDto & { keyword?: string }, @CurrentUser() user?: RequestUser) {
    return this.service.listContacts({ ...query, teamId: tenantScope(user) });
  }

  @Get('contacts/:id')
  getContact(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.getContact(id, user);
  }

  @Patch('contacts/:id')
  updateContact(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateContactDto, @CurrentUser() user?: RequestUser) {
    return this.service.updateContact(id, dto, { userId: user?.userId, userName: user?.name }, user);
  }

  @Post('contacts/:id/merge')
  mergeContacts(@Param('id', ParseIntPipe) id: number, @Body() dto: MergeContactsDto, @CurrentUser() user?: RequestUser) {
    return this.service.mergeContacts(id, dto, { userId: user?.userId, userName: user?.name }, user);
  }

  /* ---------- 渠道成本与 ROI ---------- */

  @Get('channel-costs')
  listChannelCosts(@Query() query: PageQueryDto & { keyword?: string }, @CurrentUser() user?: RequestUser) {
    return this.service.listChannelCosts({ ...query, teamId: tenantScope(user) });
  }

  @Post('channel-costs')
  createChannelCost(@Body() dto: CreateChannelCostDto, @CurrentUser() user?: RequestUser) {
    return this.service.createChannelCost(dto, { userId: user?.userId, userName: user?.name }, user);
  }

  @Delete('channel-costs/:id')
  removeChannelCost(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.removeChannelCost(id, user);
  }

  @Get('channel-roi')
  channelRoi(@Query('days') days?: string, @CurrentUser() user?: RequestUser) {
    return this.service.channelRoi(tenantScope(user), days ? Number(days) : 30);
  }

  /* ---------- 线上获客表单 ---------- */

  @Get('forms')
  listForms(@Query('teamId') teamId?: number, @CurrentUser() user?: RequestUser) {
    return this.service.listForms(tenantScope(user, teamId));
  }

  @Post('forms')
  createForm(@Body() body: any, @CurrentUser() user?: RequestUser) {
    return this.service.createForm(
      {
        title: body?.title,
        teamId: body?.teamId ?? user?.teamId ?? undefined,
        description: body?.description,
        fields: body?.fields,
        utmSource: body?.utmSource,
        utmMedium: body?.utmMedium,
        utmCampaign: body?.utmCampaign,
        landingUrl: body?.landingUrl,
        businessDesc: body?.businessDesc,
      },
      { userId: user?.userId, userName: user?.name },
    );
  }

  @Get('forms/:id')
  getForm(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.getForm(String(id), tenantScope(user));
  }

  @Patch('forms/:id')
  updateForm(@Param('id', ParseIntPipe) id: number, @Body() body: any, @CurrentUser() user?: RequestUser) {
    return this.service.updateForm(id, body, tenantScope(user));
  }

  @Delete('forms/:id')
  removeForm(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.removeForm(id, tenantScope(user));
  }

  /** 公开留资提交（无需登录，供落地页 / 小程序嵌入） */
  @Public()
  @UseGuards(PublicRateLimitGuard)
  @Post('forms/:formKey/submit')
  submitForm(@Param('formKey') formKey: string, @Body() body: any) {
    return this.service.submitForm(formKey, {
      contactName: body?.contactName,
      phone: body?.phone,
      email: body?.email,
      utmSource: body?.utmSource,
      utmMedium: body?.utmMedium,
      utmCampaign: body?.utmCampaign,
      experimentId: body?.experimentId,
      variantKey: body?.variantKey,
    });
  }

  /** 公开获取表单定义（无需登录）：供落地页渲染留资表单 */
  @Public()
  @UseGuards(PublicRateLimitGuard)
  @Get('forms/public/:formKey')
  async getPublicForm(@Param('formKey') formKey: string) {
    const form = await this.service.getForm(formKey);
    if (form.status !== 'active') throw new NotFoundException('表单不存在或未启用');
    return form;
  }

  /* ---------- 发布即获客看板 ---------- */

  @Get('published')
  acquisitionByContent(@CurrentUser() user?: RequestUser) {
    return this.service.acquisitionByContent(tenantScope(user));
  }

  /* ---------- 话术与规则 ---------- */

  @Get('rules/stats')
  ruleStats(@Query('days') days?: string, @CurrentUser() user?: RequestUser) {
    return this.service.ruleStats(tenantScope(user), days ? Number(days) : 30);
  }

  @Get('rules')
  listRules(@CurrentUser() user?: RequestUser) {
    return this.service.listRules(tenantScope(user));
  }

  @Post('rules')
  createRule(@Body() dto: CreateRuleDto) {
    return this.service.createRule(dto);
  }

  @Patch('rules/:id')
  updateRule(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateRuleDto) {
    return this.service.updateRule(id, dto);
  }
}
