import { BadRequestException, forwardRef, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, DataSource, EntityManager, In, Repository } from 'typeorm';
import { EngagementComment } from './entities/engagement-comment.entity';
import { EngagementSession } from './entities/engagement-session.entity';
import { EngagementMessage } from './entities/engagement-message.entity';
import { Lead } from './entities/lead.entity';
import { LeadActivity } from './entities/lead-activity.entity';
import { Contact } from './entities/contact.entity';
import { ChannelCost } from './entities/channel-cost.entity';
import { LeadForm } from './entities/lead-form.entity';
import { EngagementPublishedContent } from './entities/engagement-published-content.entity';
import { ReplyRule } from './entities/reply-rule.entity';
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
import { AiService } from '../ai/ai.service';
import { AccountsService } from '../accounts/accounts.service';
import { AuditService } from '../common/audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SensitiveWordService } from '../compliance/sensitive-word.service';
import { TeamsService } from '../auth/teams.service';
import { assertTeam } from '../auth/tenant';
import type { RequestUser } from '../auth/jwt.strategy';
import { ExperimentsService } from '../experiments/experiments.service';
import { OpenApiService } from '../openapi/open-api.service';
import { PageQueryDto, toPageResult, toSkipTake } from '../common/pagination';
import { FrequencyCounterService } from './frequency-counter.service';

/** 联系方式特征：私信里不允许直接发送（留资一律走平台官方能力） */
const CONTACT_PATTERN = /(微信|weixin|wx|wechat|电话|手机|加我|私聊我|\bqq\b|1[3-9]\d{9})/i;

/** 意图分类（与前端筛选一致） */
const INTENTS = ['consult', 'aftersale', 'complaint', 'praise', 'spam', 'competitor', 'other'];
const INTENT_LABELS: Record<string, string> = {
  consult: '咨询',
  aftersale: '售后',
  complaint: '投诉',
  praise: '夸赞',
  spam: '恶意',
  competitor: '竞品',
  other: '其他',
};

/** 默认频率上限（每账号每天 / 每小时） */
const DEFAULT_FREQUENCY = { dayComment: 50, dayDm: 100, hourTouch: 20 };

/**
 * 智能获客服务：评论互动闭环 + 私信收件箱 + 线索归因。
 *
 * 合规护栏（强制内置，不提供任何绕过开关）：
 *  1) 敏感词 / 高风险词命中 → 禁止回复或强制人工复核；
 *  2) 账号级频率上限（日评论 / 日私信 / 小时触达），超限拒绝执行而非排队放行；
 *  3) 私信禁止直接发送联系方式，只能使用平台官方留资卡；
 *  4) 用户设置 stopFlag 后不允许再自动触达；
 *  5) 所有动作写审计日志，高风险事件推送告警。
 */
@Injectable()
export class EngagementService {
  private readonly logger = new Logger(EngagementService.name);

  constructor(
    @InjectRepository(EngagementComment) private readonly comments: Repository<EngagementComment>,
    @InjectRepository(EngagementSession) private readonly sessions: Repository<EngagementSession>,
    @InjectRepository(EngagementMessage) private readonly messages: Repository<EngagementMessage>,
    @InjectRepository(Lead) private readonly leads: Repository<Lead>,
    @InjectRepository(LeadActivity) private readonly activities: Repository<LeadActivity>,
    @InjectRepository(Contact) private readonly contacts: Repository<Contact>,
    @InjectRepository(ChannelCost) private readonly channelCosts: Repository<ChannelCost>,
    @InjectRepository(ReplyRule) private readonly rules: Repository<ReplyRule>,
    private readonly ai: AiService,
    private readonly accounts: AccountsService,
    private readonly words: SensitiveWordService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly teams: TeamsService,
    @InjectRepository(LeadForm) private readonly forms: Repository<LeadForm>,
    @InjectRepository(EngagementPublishedContent)
    private readonly published: Repository<EngagementPublishedContent>,
    private readonly experiments: ExperimentsService,
    @Inject(forwardRef(() => OpenApiService)) private readonly openApi: OpenApiService,
    private readonly freq: FrequencyCounterService,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * 团队过滤（父团队可见自身与全部子孙团队）。
   * 获客模块此前完全没有租户条件，任何登录用户都能拉到全平台评论与线索，
   * 这里统一补上，调用方只需从 JWT 取 teamId 传进来。
   */
  private async teamFilter(qb: any, alias: string, teamId?: number): Promise<void> {
    if (!teamId) return;
    const tids = await this.teams.scopeIds(Number(teamId));
    qb.andWhere(`${alias}.teamId IN (:...tids)`, { tids });
  }

  /* ==================== 评论：采集 ==================== */

  async listComments(
    query: PageQueryDto & { intent?: string; riskLevel?: string; decision?: string; replied?: boolean; teamId?: number },
  ) {
    const qb = this.comments.createQueryBuilder('c');
    await this.teamFilter(qb, 'c', query.teamId);
    if (query.keyword) qb.andWhere('c.contentText LIKE :kw', { kw: `%${query.keyword}%` });
    if (query.intent) qb.andWhere('c.intent = :i', { i: query.intent });
    if (query.riskLevel) qb.andWhere('c.riskLevel = :r', { r: query.riskLevel });
    if (query.decision) qb.andWhere('c.decision = :d', { d: query.decision });
    if (query.replied !== undefined) {
      // query 参数是字符串：'false'/'true' 直接绑定会被 MySQL 当 0，必须显式转布尔
      const raw = query.replied as any;
      const rp = raw === true || raw === 'true' || raw === 1 || raw === '1';
      qb.andWhere('c.replied = :rp', { rp });
    }
    const { skip, take } = toSkipTake(query);
    const [rows, total] = await qb.orderBy('c.id', 'DESC').skip(skip).take(take).getManyAndCount();
    return toPageResult(rows.map((r) => this.toCommentView(r)), total, query);
  }

  /**
   * 采集评论入库（清洗 + 去重）。
   * 生产环境由采集任务按关键词 / 账号 / 内容维度调用开放接口写入；
   * 无开放接口时用 RPA + OCR 辅助识别后同样调用本接口。
   */
  async ingest(dto: IngestCommentDto) {
    const text = (dto.contentText || '').trim();
    if (!text) throw new BadRequestException('评论内容为空');
    if (dto.platformCommentId) {
      const dup = await this.comments.findOne({
        where: { platformCommentId: dto.platformCommentId, accountId: dto.accountId },
      });
      if (dup) return this.toCommentView(dup);
    }
    const row = this.comments.create({
      teamId: dto.teamId ?? null,
      accountId: dto.accountId,
      platform: dto.platform,
      platformCommentId: dto.platformCommentId ?? null,
      contentText: text,
      authorName: dto.authorName ?? null,
      sourceContentId: dto.sourceContentId ?? null,
      riskLevel: 'low',
      decision: 'review',
    });
    // 先查后插在并发下仍可能撞唯一索引：把「撞键」当已存在处理，而不是抛 500
    const saved = await this.comments.save(row).catch(async (err: any) => {
      if (!this.isDuplicateError(err) || !dto.platformCommentId) throw err;
      const dup = await this.comments.findOne({
        where: { platformCommentId: dto.platformCommentId, accountId: dto.accountId },
      });
      if (!dup) throw err;
      return dup;
    });
    // 采集即做一次规则打分，高风险立刻可见
    return this.toCommentView(await this.applyRiskRules(saved));
  }

  async batchIngest(dto: BatchIngestDto) {
    const out: any[] = [];
    for (const item of dto.items) {
      try {
        out.push(await this.ingest(item));
      } catch (err) {
        out.push({ error: (err as Error).message });
      }
    }
    return out;
  }

  /* ==================== 评论：理解 + 决策 ==================== */

  /**
   * 规则引擎打分：基于可维护的敏感词库做风险评分。
   * 命中 high → 熔断 forbidden；命中 medium/low → 转人工 review。规则优先于模型，保证风控不被模型输出绕过。
   */
  private async applyRiskRules(row: EngagementComment): Promise<EngagementComment> {
    const { level, hits } = await this.words.score(row.contentText);
    if (level === 'high') {
      row.riskLevel = 'high';
      row.decision = 'forbidden';
      row.escalated = true;
      row.hitRule = `高风险词：${hits.map((h) => h.word).join('、')}`;
    } else if (level === 'medium') {
      row.riskLevel = 'medium';
      row.decision = 'review';
      row.hitRule = `敏感词：${hits.map((h) => h.word).join('、')}`;
    } else {
      row.hitRule = null;
    }
    return this.comments.save(row);
  }

  /** LLM 意图识别 + 综合决策（规则优先） */
  async analyze(id: number, user?: RequestUser) {
    const row = await this.findComment(id, user, '无权操作其他团队的评论');

    // 1) 规则层
    row.intent = row.intent || null;
    const ruled = await this.applyRiskRules(row);

    // 2) 模型层：仅在未被规则判高风险时调用
    let intent = ruled.intent;
    if (ruled.riskLevel !== 'high') {
      intent = await this.detectIntent(ruled.contentText);
      ruled.intent = intent;
    }

    // 3) 决策层
    if (ruled.riskLevel === 'high') {
      ruled.decision = 'forbidden';
      ruled.escalated = true;
    } else if (ruled.riskLevel === 'medium') {
      ruled.decision = 'review';
    } else {
      const rule = await this.matchRule(ruled.intent, ruled.platform);
      ruled.decision = rule?.autoReply ? 'auto_reply' : 'review';
    }

    const saved = await this.comments.save(ruled);
    if (saved.riskLevel === 'high') {
      void this.notifications.push({
        level: 'danger',
        category: 'compliance',
        title: '评论命中高风险词',
        text: `评论 #${saved.id} 命中高风险词，已熔断并转人工（${saved.hitRule}）`,
        linkPath: '/engagement/comments',
        source: 'engagement.risk',
        teamId: saved.teamId ?? undefined,
        dedupeKey: `engagement.comment:${saved.id}`,
      });
    }
    await this.audit.record({
      accountId: saved.accountId,
      action: 'comment.analyze',
      targetType: 'engagement_comment',
      targetId: saved.id,
      detail: { intent: saved.intent, riskLevel: saved.riskLevel, decision: saved.decision },
    });
    return this.toCommentView(saved);
  }

  /** 批量分析未处理的评论 */
  async analyzePending(limit = 50) {
    const rows = await this.comments.find({
      where: { intent: null as any },
      order: { id: 'DESC' },
      take: limit,
    });
    const out: any[] = [];
    for (const r of rows) {
      try {
        out.push(await this.analyze(r.id));
      } catch (err) {
        out.push({ id: r.id, error: (err as Error).message });
      }
    }
    return out;
  }

  /** 调用模型识别意图；失败时降级为 other，不阻断流程 */
  private async detectIntent(text: string): Promise<string> {
    const prompt = [
      '你是社媒评论分类助手。请判断下面这条评论的意图，只能从这些选项中选一个并原样输出英文标识：',
      `consult(咨询) / aftersale(售后) / complaint(投诉) / praise(夸赞) / spam(恶意) / competitor(竞品) / other(其他)`,
      `评论：${text.slice(0, 500)}`,
    ].join('\n');
    try {
      const res = await this.ai.invoke({ prompt, params: { temperature: 0, maxTokens: 16 } });
      const hit = INTENTS.find((i) => res.content.toLowerCase().includes(i));
      return hit || 'other';
    } catch (err) {
      this.logger.warn(`意图识别失败，降级为 other：${(err as Error).message}`);
      return 'other';
    }
  }

  /* ==================== 合规：停止触达 ==================== */

  /**
   * 用户标记 stopFlag 后，评论回复与私信发送都必须拒绝。
   * 线索与评论 / 会话是弱关联（sourceCommentId / sourceSessionId），
   * 两条链路分别回查，任一命中即拦截——这是文件头声明的强制护栏，不提供绕过开关。
   */
  private async assertNotStopped(ref: { sourceCommentId?: number; sourceSessionId?: number }): Promise<void> {
    const where: Record<string, number> = {};
    if (ref.sourceCommentId) where.sourceCommentId = ref.sourceCommentId;
    if (ref.sourceSessionId) where.sourceSessionId = ref.sourceSessionId;
    if (!Object.keys(where).length) return;
    const lead = await this.leads.findOne({ where });
    if (lead?.stopFlag) {
      throw new BadRequestException('该用户已要求停止触达，禁止继续回复或私信');
    }
  }

  /* ==================== 评论：执行 ==================== */

  /**
   * 回复评论（决策 → 话术变体 → 敏感词二次检查 → 频率校验 → 落库）。
   * 任何一道不通过都不会发出去。
   */
  async reply(
    id: number,
    dto: ReplyCommentDto,
    operator?: { userId?: number; userName?: string },
    user?: RequestUser,
  ) {
    const row = await this.findComment(id, user, '无权回复其他团队的评论');
    // 合规护栏：用户已要求停止触达时，人工也不能继续回复
    await this.assertNotStopped({ sourceCommentId: row.id });

    if (row.decision === 'forbidden' && !dto.manual) {
      throw new BadRequestException('该评论已被风控禁止自动回复，需人工接管');
    }
    if (row.decision === 'review' && !dto.manual) {
      throw new BadRequestException('该评论需人工复核后才能回复');
    }

    let text = dto.replyText;
    let usedRuleId: number | null = null;
    let usedVariantIndex: number | null = null;
    if (!text) {
      const rule = await this.matchRule(row.intent, row.platform);
      const variants = this.parseVariants(rule?.variants);
      if (!variants.length) throw new BadRequestException('未配置该意图的话术，请在「话术与规则」中维护');
      // 随机取变体，降低重复度；同时记录规则与变体下标，供 A/B 效果回流
      usedVariantIndex = Math.floor(Math.random() * variants.length);
      text = variants[usedVariantIndex];
      usedRuleId = rule?.id ?? null;
    }

    // 回复前敏感词二次检查（使用同一可维护词库）
    const hit = await this.words.match(text);
    if (hit.length) throw new BadRequestException(`回复命中敏感词，已拦截：${hit.map((h) => h.word).join('、')}`);

    // 频率上限：检查与占用原子完成，多实例共享同一配额窗口
    const freq = await this.consumeFrequency(row.accountId, 'dayComment');
    if (!freq.allowed) {
      throw new BadRequestException(`今日评论回复已达上限（${freq.used}/${freq.limit}），请明日再试`);
    }

    row.replied = true;
    row.replyText = text;
    row.repliedAt = new Date();
    if (usedRuleId) row.replyRuleId = usedRuleId;
    if (usedVariantIndex !== null) row.replyVariantIndex = usedVariantIndex;
    const saved = await this.comments.save(row);

    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      accountId: saved.accountId,
      action: 'comment.reply',
      targetType: 'engagement_comment',
      targetId: saved.id,
      detail: { intent: saved.intent, manual: !!dto.manual },
    });
    return this.toCommentView(saved);
  }

  /** 转人工（熔断后的人工接管入口） */
  async escalate(
    id: number,
    note: string,
    operator?: { userId?: number; userName?: string },
    user?: RequestUser,
  ) {
    const row = await this.findComment(id, user, '无权操作其他团队的评论');
    row.escalated = true;
    row.decision = 'review';
    row.hitRule = row.hitRule || note || '人工接管';
    const saved = await this.comments.save(row);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      accountId: saved.accountId,
      action: 'comment.escalate',
      targetType: 'engagement_comment',
      targetId: saved.id,
      detail: { note },
    });
    return this.toCommentView(saved);
  }

  /* ==================== 私信收件箱 ==================== */

  async listSessions(query: PageQueryDto & { status?: string; platform?: string; teamId?: number }) {
    const qb = this.sessions.createQueryBuilder('s');
    await this.teamFilter(qb, 's', query.teamId);
    if (query.status) qb.andWhere('s.status = :st', { st: query.status });
    if (query.platform) qb.andWhere('s.platform = :pf', { pf: query.platform });
    if (query.keyword) qb.andWhere('s.userNick LIKE :kw', { kw: `%${query.keyword}%` });
    const { skip, take } = toSkipTake(query);
    const [rows, total] = await qb.orderBy('s.lastMessageAt', 'DESC').skip(skip).take(take).getManyAndCount();
    return toPageResult(rows, total, query);
  }

  async createSession(dto: CreateSessionDto) {
    const row = this.sessions.create({
      teamId: dto.teamId ?? null,
      accountId: dto.accountId,
      platform: dto.platform,
      platformUserId: dto.platformUserId ?? null,
      userNick: dto.userNick ?? null,
      sourceCommentId: dto.sourceCommentId ?? null,
      status: 'open',
      unread: 0,
      lastMessageAt: new Date(),
    });
    return this.sessions.save(row);
  }

  async listMessages(sessionId: number, user?: RequestUser) {
    await this.findSession(sessionId, user, '无权查看其他团队的会话');
    // 长会话只取最近 300 条，避免一次拉全历史拖垮接口
    const rows = await this.messages.find({ where: { sessionId }, order: { id: 'DESC' }, take: 300 });
    return rows.reverse();
  }

  /**
   * 发送私信。
   * 合规约束：不得直接发送联系方式，只能使用平台官方留资卡（leadCard=true）。
   */
  async sendMessage(
    sessionId: number,
    dto: SendMessageDto,
    operator?: { userId?: number; userName?: string },
    user?: RequestUser,
  ) {
    const session = await this.findSession(sessionId, user, '无权操作其他团队的会话');
    // 合规护栏：用户已要求停止触达时，私信必须拦截
    await this.assertNotStopped({ sourceSessionId: sessionId });

    const text = (dto.content || '').trim();
    if (!text) throw new BadRequestException('消息内容为空');

    // 合规检查：联系方式不得直发
    if (CONTACT_PATTERN.test(text) && !dto.leadCard) {
      await this.messages.save(
        this.messages.create({
          sessionId,
          direction: 'out',
          content: text,
          blocked: true,
          blockedReason: '私信中不得直接发送联系方式，请改用平台官方留资卡',
          createdBy: operator?.userName,
        }),
      );
      throw new BadRequestException('私信中不得直接发送联系方式，请改用平台官方留资卡');
    }

    // 频率上限：检查与占用原子完成，多实例共享同一配额窗口
    const freq = await this.consumeFrequency(session.accountId, 'dayDm');
    if (!freq.allowed) {
      throw new BadRequestException(`今日私信数已达上限（${freq.used}/${freq.limit}）`);
    }

    const msg = await this.messages.save(
      this.messages.create({
        sessionId,
        direction: 'out',
        content: text,
        usedLeadCard: !!dto.leadCard,
        createdBy: operator?.userName,
      }),
    );
    session.lastMessageAt = new Date();
    await this.sessions.save(session);

    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      accountId: session.accountId,
      action: 'dm.send',
      targetType: 'engagement_session',
      targetId: sessionId,
      detail: { leadCard: !!dto.leadCard },
    });
    return msg;
  }

  async assignSession(sessionId: number, dto: AssignSessionDto, user?: RequestUser) {
    const session = await this.findSession(sessionId, user, '无权操作其他团队的会话');
    if (dto.assignedTo !== undefined) session.assignedTo = dto.assignedTo;
    if (dto.assignedName !== undefined) session.assignedName = dto.assignedName;
    if (dto.status) session.status = dto.status;
    return this.sessions.save(session);
  }

  /* ==================== 线索 ==================== */

  async listLeads(
    query: PageQueryDto & {
      contactStatus?: string;
      sourcePlatform?: string;
      teamId?: number;
      pool?: any;
      assignedTo?: any;
      followUpDue?: any;
    },
  ) {
    const qb = this.leads.createQueryBuilder('l');
    await this.teamFilter(qb, 'l', query.teamId);
    if (query.contactStatus) qb.andWhere('l.contactStatus = :cs', { cs: query.contactStatus });
    if (query.sourcePlatform) qb.andWhere('l.sourcePlatform = :sp', { sp: query.sourcePlatform });
    // 公海筛选
    if (query.pool === true || query.pool === 'true' || query.pool === 1 || query.pool === '1') {
      qb.andWhere('l.poolStatus = :ps', { ps: 'pool' });
    }
    // 负责人筛选（「我的线索」）
    if (query.assignedTo !== undefined && query.assignedTo !== null && query.assignedTo !== '') {
      qb.andWhere('l.assignedTo = :at', { at: Number(query.assignedTo) });
    }
    // 跟进到期（含逾期）：排除已转化 / 已流失
    if (query.followUpDue === true || query.followUpDue === 'true' || query.followUpDue === 1 || query.followUpDue === '1') {
      qb.andWhere('l.nextFollowUpAt IS NOT NULL')
        .andWhere('l.nextFollowUpAt <= :now', { now: new Date() })
        .andWhere('l.contactStatus NOT IN (:...doneStatus)', { doneStatus: ['qualified', 'lost'] });
    }
    if (query.keyword) {
      const kw = `%${query.keyword}%`;
      qb.andWhere(
        new Brackets((w) => {
          w.where('l.contactName LIKE :kw', { kw })
            .orWhere('l.remark LIKE :kw', { kw })
            .orWhere('l.contactPhone LIKE :kw', { kw })
            .orWhere('l.contactEmail LIKE :kw', { kw });
        }),
      );
    }
    const { skip, take } = toSkipTake(query);
    const [rows, total] = await qb.orderBy('l.id', 'DESC').skip(skip).take(take).getManyAndCount();
    return toPageResult(rows.map((r) => this.toLeadView(r)), total, query);
  }

  /** 创建线索（保留完整归因链 + 渠道/实验归因）；线索 / 客户 / 时间线在同一事务内写入 */
  async createLead(dto: CreateLeadDto, operator?: { userId?: number; userName?: string }) {
    const saved = await this.dataSource.transaction(async (manager) => {
      const leadRepo = manager.getRepository(Lead);
      const activityRepo = manager.getRepository(LeadActivity);
      const row = leadRepo.create({
        teamId: dto.teamId ?? null,
        sourcePlatform: dto.sourcePlatform,
        sourceAccountId: dto.sourceAccountId ?? null,
        sourceContentId: dto.sourceContentId ?? null,
        sourceCommentId: dto.sourceCommentId ?? null,
        sourceSessionId: dto.sourceSessionId ?? null,
        contactName: dto.contactName ?? null,
        contactPhone: dto.phone ?? null,
        contactEmail: dto.email ?? null,
        utmSource: dto.utmSource ?? null,
        utmMedium: dto.utmMedium ?? null,
        utmCampaign: dto.utmCampaign ?? null,
        experimentId: dto.experimentId ?? null,
        variantKey: dto.variantKey ?? null,
        contactStatus: 'new',
        consentFlag: false,
        stopFlag: false,
        poolStatus: 'pool',
      });
      const entity = await leadRepo.save(row);
      // 客户主数据：同一客户（团队 + 姓名）自动归并，与线索同事务，避免 contactId 为空 / 统计失真
      const contact = await this.ensureContact(
        entity.teamId ?? null,
        entity.contactName,
        entity.sourcePlatform,
        entity.contactPhone,
        entity.contactEmail,
        manager,
      );
      if (contact) {
        entity.contactId = contact.id;
        await leadRepo.save(entity);
        await this.refreshContactStats(contact.id, manager);
      }
      // 跟进时间线：线索创建
      await activityRepo.save(
        activityRepo.create({
          teamId: entity.teamId ?? null,
          leadId: entity.id,
          type: 'system',
          content: `线索创建（来源：${entity.sourcePlatform}${entity.utmSource ? ` / ${entity.utmSource}` : ''}）`,
          toStatus: 'new',
          operatorId: operator?.userId ?? null,
          operatorName: operator?.userName ?? null,
        }),
      );
      return entity;
    });

    // 以下为旁路副作用：失败只记日志，不回滚已提交的线索
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'lead.create',
      targetType: 'lead',
      targetId: saved.id,
      detail: { sourcePlatform: saved.sourcePlatform, sourceContentId: saved.sourceContentId },
    });
    void this.openApi.trigger('lead.created', this.toLeadView(saved)).catch(() => undefined);
    if (saved.experimentId && saved.variantKey) {
      void this.experiments.track(saved.experimentId, saved.variantKey, 'lead').catch(() => undefined);
    }
    if (saved.sourceContentId) {
      try {
        await this.published.increment({ contentId: saved.sourceContentId }, 'leadCount', 1);
      } catch (e: any) {
        this.logger.warn(`发布获客计数失败 content=${saved.sourceContentId}：${e?.message || e}`);
      }
    }
    // AI 意向评分 / 自动标签 / 画像（失败降级，不阻断主流程）
    const insight = await this.aiLeadInsight(saved).catch(() => null);
    if (insight) {
      saved.aiScore = insight.score ?? null;
      saved.aiTags = insight.tags?.length ? JSON.stringify(insight.tags) : null;
      saved.aiSummary = insight.summary ?? null;
      saved.aiScoredAt = new Date();
      await this.leads.save(saved);
    }
    return saved;
  }

  /** 从私信会话转化线索（自动带上来源内容 / 评论） */
  async convertFromSession(
    sessionId: number,
    operator?: { userId?: number; userName?: string },
    user?: RequestUser,
  ) {
    const session = await this.findSession(sessionId, user, '无权把其他团队的会话转成线索');
    const exist = await this.leads.findOne({ where: { sourceSessionId: sessionId } });
    if (exist) return exist;
    return this.createLead(
      {
        sourcePlatform: session.platform,
        sourceAccountId: session.accountId,
        sourceContentId: session.sourceContentId ?? undefined,
        sourceCommentId: session.sourceCommentId ?? undefined,
        sourceSessionId: sessionId,
        contactName: session.userNick ?? undefined,
        teamId: session.teamId ?? undefined,
      },
      operator,
    );
  }

  async updateLead(
    id: number,
    dto: UpdateLeadDto,
    operator?: { userId?: number; userName?: string },
    user?: RequestUser,
  ) {
    const row = await this.findLead(id, user, '无权修改其他团队的线索');
    const fromStatus = row.contactStatus;
    const fromAssigned = row.assignedName;
    const fromAssignedTo = row.assignedTo;
    if (dto.contactStatus) row.contactStatus = dto.contactStatus;
    if (dto.consentFlag !== undefined) row.consentFlag = dto.consentFlag;
    if (dto.stopFlag !== undefined) row.stopFlag = dto.stopFlag;
    if (dto.phone !== undefined) row.contactPhone = dto.phone;
    if (dto.email !== undefined) row.contactEmail = dto.email;
    if (dto.assignedTo !== undefined) row.assignedTo = dto.assignedTo;
    if (dto.assignedName !== undefined) row.assignedName = dto.assignedName;
    if (dto.remark !== undefined) row.remark = dto.remark;
    // 负责人变化时同步公海状态
    if (dto.assignedTo !== undefined || dto.assignedName !== undefined) {
      row.poolStatus = row.assignedTo ? 'owned' : 'pool';
    }
    const saved = await this.leads.save(row);
    // 跟进时间线：状态 / 分配变更（失败降级，不阻断主流程）
    try {
      if (dto.contactStatus && dto.contactStatus !== fromStatus) {
        await this.activities.save(
          this.activities.create({
            teamId: saved.teamId ?? null,
            leadId: id,
            type: 'status',
            content: `状态变更 ${fromStatus} → ${dto.contactStatus}`,
            fromStatus,
            toStatus: dto.contactStatus,
            operatorId: operator?.userId ?? null,
            operatorName: operator?.userName ?? null,
          }),
        );
      } else if (
        (dto.assignedName !== undefined && dto.assignedName !== fromAssigned) ||
        (dto.assignedTo !== undefined && dto.assignedTo !== fromAssignedTo)
      ) {
        await this.activities.save(
          this.activities.create({
            teamId: saved.teamId ?? null,
            leadId: id,
            type: 'assign',
            content: `负责人变更 ${fromAssigned || '未分配'} → ${saved.assignedName || '未分配'}`,
            operatorId: operator?.userId ?? null,
            operatorName: operator?.userName ?? null,
          }),
        );
      }
    } catch (e: any) {
      this.logger.warn(`线索跟进记录写入失败：${e?.message || e}`);
    }
    // 联系方式回填客户档案（仅在档案为空时补）
    if (saved.contactId && (dto.phone || dto.email)) {
      try {
        const contact = await this.contacts.findOne({ where: { id: saved.contactId } });
        if (contact) {
          if (dto.phone && !contact.phone) contact.phone = dto.phone;
          if (dto.email && !contact.email) contact.email = dto.email;
          await this.contacts.save(contact);
        }
      } catch (e: any) {
        this.logger.warn(`客户联系方式同步失败 lead=${id}：${e?.message || e}`);
      }
    }
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'lead.update',
      targetType: 'lead',
      targetId: id,
      detail: { ...dto },
    });
    // 线索转化为商机：外发 lead.converted 事件
    if (dto.contactStatus === 'qualified') {
      void this.openApi.trigger('lead.converted', this.toLeadView(saved)).catch(() => undefined);
    }
    if (dto.stopFlag) {
      void this.notifications.push({
        level: 'warning',
        category: 'engagement',
        title: '线索停止触达',
        text: `线索 #${id} 已标记「停止触达」，禁止继续自动联系`,
        linkPath: '/engagement/leads',
        source: 'engagement.lead',
        teamId: saved.teamId ?? undefined,
        dedupeKey: `engagement.lead.stop:${id}`,
      });
    }
    return saved;
  }

  /* ==================== 线索跟进闭环 ==================== */

  /** 跟进时间线（倒序） */
  async listLeadActivities(leadId: number, user?: RequestUser) {
    await this.findLead(leadId, user, '无权查看其他团队的线索');
    return this.activities.find({ where: { leadId }, order: { id: 'DESC' } });
  }

  /** 新增跟进记录：写时间线 + 刷新最近联系 / 下次跟进 / 可选推进状态 */
  async addLeadActivity(
    leadId: number,
    dto: CreateLeadActivityDto,
    operator?: { userId?: number; userName?: string },
    user?: RequestUser,
  ) {
    const lead = await this.findLead(leadId, user, '无权操作其他团队的线索');
    const fromStatus = lead.contactStatus;
    lead.lastContactAt = new Date();
    if (dto.toStatus) lead.contactStatus = dto.toStatus;
    if (dto.nextFollowUpAt !== undefined) {
      lead.nextFollowUpAt = dto.nextFollowUpAt ? new Date(dto.nextFollowUpAt) : null;
    }
    await this.leads.save(lead);
    const nextAt = dto.nextFollowUpAt ? new Date(dto.nextFollowUpAt) : null;
    const row = await this.activities.save(
      this.activities.create({
        teamId: lead.teamId ?? null,
        leadId,
        type: dto.type,
        content: (dto.content || '').trim() || '—',
        fromStatus,
        toStatus: dto.toStatus ?? null,
        operatorId: operator?.userId ?? null,
        operatorName: operator?.userName ?? null,
        nextFollowUpAt: nextAt,
      }),
    );
    if (dto.toStatus === 'qualified' && fromStatus !== 'qualified') {
      void this.openApi.trigger('lead.converted', this.toLeadView(lead)).catch(() => undefined);
    }
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'lead.follow',
      targetType: 'lead',
      targetId: leadId,
      detail: { type: dto.type, toStatus: dto.toStatus, nextFollowUpAt: dto.nextFollowUpAt },
    });
    return { activity: row, lead: this.toLeadView(lead) };
  }

  /** 认领线索（公海 → 私有） */
  async claimLead(leadId: number, operator?: { userId?: number; userName?: string }, user?: RequestUser) {
    const lead = await this.findLead(leadId, user, '无权认领其他团队的线索');
    if (lead.poolStatus === 'owned' || lead.assignedTo) {
      throw new BadRequestException('该线索已被认领');
    }
    lead.assignedTo = operator?.userId ?? null;
    lead.assignedName = operator?.userName ?? null;
    lead.poolStatus = 'owned';
    const saved = await this.leads.save(lead);
    await this.activities.save(
      this.activities.create({
        teamId: saved.teamId ?? null,
        leadId,
        type: 'assign',
        content: `认领线索（${operator?.userName || '当前用户'}）`,
        operatorId: operator?.userId ?? null,
        operatorName: operator?.userName ?? null,
      }),
    );
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'lead.claim',
      targetType: 'lead',
      targetId: leadId,
    });
    return this.toLeadView(saved);
  }

  /** 释放线索回公海 */
  async releaseLead(leadId: number, operator?: { userId?: number; userName?: string }, user?: RequestUser) {
    const lead = await this.findLead(leadId, user, '无权释放其他团队的线索');
    const prev = lead.assignedName || '未分配';
    lead.assignedTo = null;
    lead.assignedName = null;
    lead.poolStatus = 'pool';
    const saved = await this.leads.save(lead);
    await this.activities.save(
      this.activities.create({
        teamId: saved.teamId ?? null,
        leadId,
        type: 'assign',
        content: `释放回公海（原负责人：${prev}）`,
        operatorId: operator?.userId ?? null,
        operatorName: operator?.userName ?? null,
      }),
    );
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'lead.release',
      targetType: 'lead',
      targetId: leadId,
    });
    return this.toLeadView(saved);
  }

  /** 批量分配（指定负责人）；逐条返回跳过原因 */
  async bulkAssignLeads(dto: BulkAssignLeadsDto, operator?: { userId?: number; userName?: string }, user?: RequestUser) {
    const ids = (dto.ids || []).map(Number).filter((n) => Number.isFinite(n) && n > 0);
    if (!ids.length) throw new BadRequestException('请选择线索');
    const tids = user && user.role !== 'admin' && user.teamId ? await this.teams.scopeIds(Number(user.teamId)) : null;
    const rows = await this.leads.find({ where: { id: In(ids) } });
    let ok = 0;
    const skipped: { id: number; reason: string }[] = [];
    for (const row of rows) {
      if (tids && (!row.teamId || !tids.includes(Number(row.teamId)))) {
        skipped.push({ id: row.id, reason: '无权限' });
        continue;
      }
      row.assignedTo = dto.assignedTo ?? null;
      row.assignedName = dto.assignedName ?? null;
      row.poolStatus = dto.assignedTo || dto.assignedName ? 'owned' : 'pool';
      await this.leads.save(row);
      await this.activities.save(
        this.activities.create({
          teamId: row.teamId ?? null,
          leadId: row.id,
          type: 'assign',
          content: `批量分配 → ${dto.assignedName || '未分配'}`,
          operatorId: operator?.userId ?? null,
          operatorName: operator?.userName ?? null,
        }),
      );
      ok += 1;
    }
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'lead.bulk_assign',
      targetType: 'lead',
      detail: { ids, assignedTo: dto.assignedTo, assignedName: dto.assignedName, ok, skipped: skipped.length },
    });
    return { ok, skipped };
  }

  /** 自动分配：未指定 ids 时从公海取，按轮询 / 高意向优先分给成员 */
  async autoAssignLeads(dto: AutoAssignLeadsDto, operator?: { userId?: number; userName?: string }, user?: RequestUser) {
    const assignees = (dto.assignees || []).filter((a) => a && (a.id || a.name));
    if (!assignees.length) throw new BadRequestException('请提供分配成员');
    const tids = user && user.role !== 'admin' && user.teamId ? await this.teams.scopeIds(Number(user.teamId)) : null;
    let candidates: Lead[];
    if (dto.ids?.length) {
      const ids = dto.ids.map(Number).filter((n) => Number.isFinite(n) && n > 0);
      candidates = await this.leads.find({ where: { id: In(ids) } });
      if (tids) candidates = candidates.filter((r) => r.teamId && tids.includes(Number(r.teamId)));
    } else {
      const qb = this.leads.createQueryBuilder('l');
      if (dto.fromPool !== false) qb.andWhere('l.poolStatus = :ps', { ps: 'pool' });
      if (tids) qb.andWhere('l.teamId IN (:...tids)', { tids });
      qb.orderBy('l.id', 'ASC').take(Math.min(Number(dto.limit) || 50, 200));
      candidates = await qb.getMany();
    }
    if (dto.strategy === 'by_score') {
      candidates = [...candidates].sort((a, b) => (b.aiScore || 0) - (a.aiScore || 0));
    }
    let i = 0;
    for (const row of candidates) {
      const who = assignees[i % assignees.length];
      row.assignedTo = who.id ?? null;
      row.assignedName = who.name ?? null;
      row.poolStatus = 'owned';
      await this.leads.save(row);
      await this.activities.save(
        this.activities.create({
          teamId: row.teamId ?? null,
          leadId: row.id,
          type: 'assign',
          content: `自动分配 → ${who.name || who.id}`,
          operatorId: operator?.userId ?? null,
          operatorName: operator?.userName ?? null,
        }),
      );
      i += 1;
    }
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'lead.auto_assign',
      targetType: 'lead',
      detail: { assigned: candidates.length, strategy: dto.strategy || 'round_robin' },
    });
    return { assigned: candidates.length, strategy: dto.strategy || 'round_robin' };
  }

  /** 跟进到期列表（含逾期），按下次跟进时间升序 */
  async followUps(teamId?: number, withinDays = 0) {
    const tids = teamId ? await this.teams.scopeIds(Number(teamId)) : undefined;
    const qb = this.leads
      .createQueryBuilder('l')
      .where('l.nextFollowUpAt IS NOT NULL')
      .andWhere('l.contactStatus NOT IN (:...doneStatus)', { doneStatus: ['qualified', 'lost'] });
    if (tids) qb.andWhere('l.teamId IN (:...tids)', { tids });
    const until = new Date();
    if (withinDays > 0) until.setDate(until.getDate() + withinDays);
    qb.andWhere('l.nextFollowUpAt <= :until', { until });
    qb.orderBy('l.nextFollowUpAt', 'ASC').take(200);
    const rows = await qb.getMany();
    const nowTs = Date.now();
    return rows.map((r) => ({
      ...this.toLeadView(r),
      overdue: r.nextFollowUpAt ? new Date(r.nextFollowUpAt).getTime() < nowTs : false,
    }));
  }

  /** 线索看板统计：公海 / 私有 / 跟进逾期 / 今日新增 / 转化率 */
  async leadStats(teamId?: number) {
    const tids = teamId ? await this.teams.scopeIds(Number(teamId)) : undefined;
    const base = tids ? { teamId: In(tids) } : {};
    const [total, pool, owned, qualified, lost] = await Promise.all([
      this.leads.count({ where: { ...base } }),
      this.leads.count({ where: { ...base, poolStatus: 'pool' } }),
      this.leads.count({ where: { ...base, poolStatus: 'owned' } }),
      this.leads.count({ where: { ...base, contactStatus: 'qualified' } }),
      this.leads.count({ where: { ...base, contactStatus: 'lost' } }),
    ]);
    const qbOverdue = this.leads
      .createQueryBuilder('l')
      .where('l.nextFollowUpAt IS NOT NULL')
      .andWhere('l.nextFollowUpAt <= :now', { now: new Date() })
      .andWhere('l.contactStatus NOT IN (:...doneStatus)', { doneStatus: ['qualified', 'lost'] });
    if (tids) qbOverdue.andWhere('l.teamId IN (:...tids)', { tids });
    const overdue = await qbOverdue.getCount();
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const qbToday = this.leads.createQueryBuilder('l').where('l.createdAt >= :start', { start });
    if (tids) qbToday.andWhere('l.teamId IN (:...tids)', { tids });
    const todayNew = await qbToday.getCount();
    return {
      total,
      pool,
      owned,
      qualified,
      lost,
      overdue,
      todayNew,
      conversionRate: total ? Math.round((qualified / total) * 1000) / 10 : 0,
    };
  }

  /**
   * 跟进到期提醒：扫描到期未完成的线索，按「团队 + 负责人」聚合推送。
   * 按天去重，避免同一批线索每轮定时任务都重复告警。
   */
  async remindDueFollowUps(): Promise<{ total: number; reminded: number }> {
    const rows = await this.leads
      .createQueryBuilder('l')
      .where('l.nextFollowUpAt IS NOT NULL')
      .andWhere('l.nextFollowUpAt <= :now', { now: new Date() })
      .andWhere('l.contactStatus NOT IN (:...doneStatus)', { doneStatus: ['qualified', 'lost'] })
      .andWhere('l.stopFlag = :sf', { sf: false })
      .orderBy('l.nextFollowUpAt', 'ASC')
      .getMany();
    if (!rows.length) return { total: 0, reminded: 0 };

    const day = new Date().toISOString().slice(0, 10);
    const groups = new Map<string, { teamId?: number; assignedName?: string; count: number }>();
    for (const lead of rows) {
      const key = `${lead.teamId ?? 0}:${lead.assignedName || '未分配'}`;
      const g = groups.get(key) || { teamId: lead.teamId ?? undefined, assignedName: lead.assignedName || '未分配', count: 0 };
      g.count += 1;
      groups.set(key, g);
    }

    let reminded = 0;
    for (const [key, g] of groups) {
      try {
        await this.notifications.push({
          level: 'warning',
          category: 'engagement',
          title: '线索跟进到期',
          text: `${g.assignedName} 有 ${g.count} 条线索已到期跟进，请及时处理`,
          linkPath: '/engagement/leads',
          source: 'engagement.followup',
          teamId: g.teamId,
          dedupeKey: `engagement.followup:${key}:${day}`,
        });
        reminded += 1;
      } catch (e: any) {
        this.logger.warn(`跟进提醒推送失败 ${key}：${e?.message || e}`);
      }
    }
    return { total: rows.length, reminded };
  }

  /* ==================== 线索导入 / 导出 ==================== */

  /** 导出线索 CSV（团队隔离，含联系方式；供运营备份 / 外部 CRM 迁移） */
  async exportLeadsCsv(teamId?: number) {
    const qb = this.leads.createQueryBuilder('l').orderBy('l.id', 'DESC').take(5000);
    await this.teamFilter(qb, 'l', teamId);
    const rows = await qb.getMany();
    const headers = [
      'id',
      'contactName',
      'contactPhone',
      'contactEmail',
      'sourcePlatform',
      'sourceAccountId',
      'sourceContentId',
      'sourceCommentId',
      'sourceSessionId',
      'contactStatus',
      'poolStatus',
      'assignedName',
      'utmSource',
      'utmMedium',
      'utmCampaign',
      'aiScore',
      'remark',
      'createdAt',
    ];
    const esc = (v: any) => {
      const s = v == null ? '' : v instanceof Date ? v.toISOString() : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [headers.join(',')];
    for (const r of rows) lines.push(headers.map((h) => esc((r as any)[h])).join(','));
    return { filename: `leads-${Date.now()}.csv`, total: rows.length, content: lines.join('\n') };
  }

  /**
   * 导入线索（前端已解析为对象数组）：
   *  - 按团队 + 手机 / 邮箱去重，避免重复导入；
   *  - 逐行调用 createLead（含客户归并与跟进时间线），单行失败只记原因。
   */
  async importLeads(
    dto: ImportLeadsDto,
    operator?: { userId?: number; userName?: string },
    user?: RequestUser,
  ) {
    const rows = (dto.rows || []).slice(0, 1000);
    if (!rows.length) throw new BadRequestException('没有可导入的数据');
    const teamId = dto.teamId ?? user?.teamId ?? null;
    await assertTeam(user, teamId, this.teams, '无权导入到其他团队');

    const findDup = async (col: string, val: string): Promise<Lead | null> => {
      const qb = this.leads.createQueryBuilder('l').where(`l.${col} = :val`, { val });
      if (teamId) qb.andWhere('l.teamId = :tid', { tid: teamId });
      else qb.andWhere('l.teamId IS NULL');
      return qb.getOne();
    };

    let created = 0;
    const skipped: { row: number; reason: string }[] = [];
    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i] || {};
      const contactName = String(r.contactName ?? r.name ?? '').trim();
      const phone = String(r.contactPhone ?? r.phone ?? '').trim();
      const email = String(r.contactEmail ?? r.email ?? '').trim();
      if (!contactName && !phone && !email) {
        skipped.push({ row: i + 1, reason: '缺少联系人 / 手机 / 邮箱' });
        continue;
      }
      const dup = (phone && (await findDup('contactPhone', phone))) || (email && (await findDup('contactEmail', email))) || null;
      if (dup) {
        skipped.push({ row: i + 1, reason: `重复线索 #${(dup as Lead).id}` });
        continue;
      }
      try {
        await this.createLead(
          {
            sourcePlatform: String(r.sourcePlatform || 'import'),
            contactName: contactName || undefined,
            phone: phone || undefined,
            email: email || undefined,
            utmSource: r.utmSource ? String(r.utmSource) : undefined,
            utmMedium: r.utmMedium ? String(r.utmMedium) : undefined,
            utmCampaign: r.utmCampaign ? String(r.utmCampaign) : undefined,
            teamId: teamId ?? undefined,
          },
          operator,
        );
        created += 1;
      } catch (e: any) {
        skipped.push({ row: i + 1, reason: e?.message || '导入失败' });
      }
    }
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'lead.import',
      targetType: 'lead',
      detail: { total: rows.length, created, skipped: skipped.length },
    });
    return { total: rows.length, created, skipped };
  }

  /* ==================== 客户主数据 / 客户 360 ==================== */

  /** 客户列表（团队隔离，关键词匹配姓名 / 手机 / 邮箱） */
  async listContacts(query: PageQueryDto & { keyword?: string; teamId?: number }) {
    const qb = this.contacts.createQueryBuilder('c');
    await this.teamFilter(qb, 'c', query.teamId);
    if (query.keyword) {
      qb.andWhere('(c.name LIKE :kw OR c.phone LIKE :kw OR c.email LIKE :kw)', { kw: `%${query.keyword}%` });
    }
    const { skip, take } = toSkipTake(query);
    const [rows, total] = await qb.orderBy('c.id', 'DESC').skip(skip).take(take).getManyAndCount();
    return toPageResult(rows.map((r) => this.toContactView(r)), total, query);
  }

  /** 客户 360：档案 + 名下线索 + 跨线索跟进时间线 */
  async getContact(id: number, user?: RequestUser) {
    const contact = await this.findContact(id, user, '无权查看其他团队的客户');
    const leads = await this.leads.find({ where: { contactId: id }, order: { id: 'DESC' } });
    const leadIds = leads.map((l) => l.id);
    let activities: LeadActivity[] = [];
    if (leadIds.length) {
      activities = await this.activities.find({
        where: { leadId: In(leadIds) },
        order: { id: 'DESC' },
        take: 100,
      });
    }
    return {
      ...this.toContactView(contact),
      leads: leads.map((l) => this.toLeadView(l)),
      activities,
    };
  }

  /** 更新客户档案（姓名 / 手机 / 邮箱 / 备注） */
  async updateContact(
    id: number,
    dto: UpdateContactDto,
    operator?: { userId?: number; userName?: string },
    user?: RequestUser,
  ) {
    const contact = await this.findContact(id, user, '无权修改其他团队的客户');
    if (dto.name !== undefined) contact.name = dto.name;
    if (dto.phone !== undefined) contact.phone = dto.phone;
    if (dto.email !== undefined) contact.email = dto.email;
    if (dto.remark !== undefined) contact.remark = dto.remark;
    const saved = await this.contacts.save(contact);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'contact.update',
      targetType: 'contact',
      targetId: id,
      detail: { ...dto },
    });
    return this.toContactView(saved);
  }

  /** 合并客户：被合并客户名下的线索统一挂到主客户，随后删除被合并档案 */
  async mergeContacts(
    primaryId: number,
    dto: MergeContactsDto,
    operator?: { userId?: number; userName?: string },
    user?: RequestUser,
  ) {
    await this.findContact(primaryId, user, '无权合并其他团队的客户');
    const ids = (dto.ids || []).map(Number).filter((n) => Number.isFinite(n) && n > 0 && n !== primaryId);
    if (!ids.length) throw new BadRequestException('请选择要合并的客户');
    // 合并过程（线索改挂 + 删除被合并档案 + 重算主档）放在同一事务，避免中途失败数据错位
    const moved = await this.dataSource.transaction(async (manager) => {
      const leadRepo = manager.getRepository(Lead);
      const contactRepo = manager.getRepository(Contact);
      const rows = await contactRepo.find({ where: { id: In(ids) } });
      let movedCount = 0;
      for (const row of rows) {
        await assertTeam(user, row.teamId, this.teams, '无权合并其他团队的客户');
        const leads = await leadRepo.find({ where: { contactId: row.id } });
        for (const lead of leads) {
          lead.contactId = primaryId;
          await leadRepo.save(lead);
          movedCount += 1;
        }
        await contactRepo.delete(row.id);
      }
      await this.refreshContactStats(primaryId, manager);
      return movedCount;
    });
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'contact.merge',
      targetType: 'contact',
      targetId: primaryId,
      detail: { mergedIds: ids, movedLeads: moved },
    });
    return this.getContact(primaryId, user);
  }

  /** 按「团队 + 姓名」找客户，不存在则创建；返回档案（可用事务 manager 复用连接） */
  private async ensureContact(
    teamId: number | null,
    name?: string | null,
    platform?: string,
    phone?: string | null,
    email?: string | null,
    manager?: EntityManager,
  ): Promise<Contact | null> {
    const trimmed = (name || '').trim().slice(0, 128);
    if (!trimmed) return null;
    const contacts = manager ? manager.getRepository(Contact) : this.contacts;
    const qb = contacts.createQueryBuilder('c').where('c.name = :name', { name: trimmed });
    if (teamId) qb.andWhere('c.teamId = :tid', { tid: teamId });
    else qb.andWhere('c.teamId IS NULL');
    let contact = await qb.getOne();
    if (!contact) {
      contact = await contacts.save(
        contacts.create({
          teamId: teamId ?? null,
          name: trimmed,
          phone: phone?.trim() || null,
          email: email?.trim() || null,
          platforms: platform ? JSON.stringify([platform]) : null,
          leadCount: 0,
          qualifiedCount: 0,
        }),
      );
    } else {
      let dirty = false;
      if (platform) {
        const set = new Set(this.parseJsonArray(contact.platforms));
        if (!set.has(platform)) {
          set.add(platform);
          contact.platforms = JSON.stringify([...set]);
          dirty = true;
        }
      }
      if (phone?.trim() && !contact.phone) {
        contact.phone = phone.trim();
        dirty = true;
      }
      if (email?.trim() && !contact.email) {
        contact.email = email.trim();
        dirty = true;
      }
      if (dirty) contact = await contacts.save(contact);
    }
    return contact;
  }

  /** 重算客户档案聚合指标（线索数 / 转化数 / 最高分 / 最近联系 / 平台覆盖） */
  private async refreshContactStats(contactId: number, manager?: EntityManager): Promise<void> {
    const contacts = manager ? manager.getRepository(Contact) : this.contacts;
    const leadsRepo = manager ? manager.getRepository(Lead) : this.leads;
    const contact = await contacts.findOne({ where: { id: contactId } });
    if (!contact) return;
    const rows = await leadsRepo.find({ where: { contactId } });
    contact.leadCount = rows.length;
    contact.qualifiedCount = rows.filter((r) => r.contactStatus === 'qualified').length;
    const maxScore = rows.reduce((m, r) => Math.max(m, Number(r.aiScore) || 0), 0);
    contact.aiScore = maxScore || null;
    const lastTs = rows.reduce((m, r) => {
      const a = r.lastContactAt ? new Date(r.lastContactAt).getTime() : 0;
      const b = r.createdAt ? new Date(r.createdAt).getTime() : 0;
      return Math.max(m, a, b);
    }, 0);
    contact.lastContactAt = lastTs ? new Date(lastTs) : null;
    const platforms = new Set<string>();
    rows.forEach((r) => {
      if (r.sourcePlatform) platforms.add(r.sourcePlatform);
    });
    contact.platforms = platforms.size ? JSON.stringify([...platforms]) : null;
    await contacts.save(contact);
  }

  private toContactView(r: Contact) {
    return { ...r, platforms: this.parseJsonArray(r.platforms) };
  }

  private parseJsonArray(raw?: string | null): string[] {
    if (!raw) return [];
    try {
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.map(String) : [];
    } catch {
      return [];
    }
  }

  private async findContact(id: number, user?: RequestUser, message = '无权访问其他团队的客户'): Promise<Contact> {
    const row = await this.contacts.findOne({ where: { id } });
    if (!row) throw new NotFoundException('客户不存在');
    await assertTeam(user, row.teamId, this.teams, message);
    return row;
  }

  /* ==================== 渠道成本与 ROI ==================== */

  async listChannelCosts(query: PageQueryDto & { keyword?: string; teamId?: number }) {
    const qb = this.channelCosts.createQueryBuilder('x');
    await this.teamFilter(qb, 'x', query.teamId);
    if (query.keyword) {
      qb.andWhere('(x.channel LIKE :kw OR x.campaign LIKE :kw)', { kw: `%${query.keyword}%` });
    }
    const { skip, take } = toSkipTake(query);
    const [rows, total] = await qb.orderBy('x.id', 'DESC').skip(skip).take(take).getManyAndCount();
    return toPageResult(rows.map((r) => this.toChannelCostView(r)), total, query);
  }

  async createChannelCost(
    dto: CreateChannelCostDto,
    operator?: { userId?: number; userName?: string },
    user?: RequestUser,
  ) {
    const row = this.channelCosts.create({
      teamId: dto.teamId ?? user?.teamId ?? null,
      channel: dto.channel,
      campaign: dto.campaign ?? null,
      periodStart: dto.periodStart ? new Date(dto.periodStart) : null,
      periodEnd: dto.periodEnd ? new Date(dto.periodEnd) : null,
      amount: Number(dto.amount) || 0,
      note: dto.note ?? null,
      createdBy: operator?.userName ?? null,
    });
    const saved = await this.channelCosts.save(row);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'channel_cost.create',
      targetType: 'channel_cost',
      targetId: saved.id,
      detail: { channel: saved.channel, amount: saved.amount },
    });
    return this.toChannelCostView(saved);
  }

  async removeChannelCost(id: number, user?: RequestUser) {
    const row = await this.channelCosts.findOne({ where: { id } });
    if (!row) throw new NotFoundException('成本记录不存在');
    await assertTeam(user, row.teamId, this.teams, '无权操作其他团队的成本记录');
    await this.channelCosts.delete(id);
    return { id };
  }

  /** 渠道 ROI：线索归因（utmSource / sourcePlatform）与渠道成本对齐，输出 CPL 与转化成本 */
  async channelRoi(teamId?: number, days = 30) {
    const since = new Date();
    since.setDate(since.getDate() - Math.max(1, Number(days) || 30));
    const tids = teamId ? await this.teams.scopeIds(Number(teamId)) : undefined;

    const leadQb = this.leads
      .createQueryBuilder('l')
      .select("COALESCE(NULLIF(l.utmSource, ''), l.sourcePlatform)", 'channel')
      .addSelect('COUNT(l.id)', 'leads')
      .addSelect("SUM(CASE WHEN l.contactStatus = 'qualified' THEN 1 ELSE 0 END)", 'qualified')
      .where('l.createdAt >= :since', { since })
      .groupBy("COALESCE(NULLIF(l.utmSource, ''), l.sourcePlatform)");
    if (tids) leadQb.andWhere('l.teamId IN (:...tids)', { tids });
    const leadRows = await leadQb.getRawMany();

    const costQb = this.channelCosts
      .createQueryBuilder('x')
      .select('x.channel', 'channel')
      .addSelect('SUM(x.amount)', 'cost')
      .where('(x.periodEnd IS NULL OR x.periodEnd >= :since)', { since })
      .groupBy('x.channel');
    if (tids) costQb.andWhere('x.teamId IN (:...tids)', { tids });
    const costRows = await costQb.getRawMany();

    const costMap = new Map<string, number>();
    for (const r of costRows) costMap.set(String((r as any).channel), Number((r as any).cost) || 0);

    const map = new Map<string, any>();
    for (const r of leadRows) {
      const channel = String((r as any).channel || 'unknown');
      map.set(channel, {
        channel,
        leads: Number((r as any).leads) || 0,
        qualified: Number((r as any).qualified) || 0,
        cost: costMap.get(channel) ?? 0,
      });
    }
    for (const [channel, cost] of costMap) {
      if (!map.has(channel)) map.set(channel, { channel, leads: 0, qualified: 0, cost });
    }

    const rows = [...map.values()]
      .map((r) => ({
        ...r,
        cpl: r.leads ? Math.round((r.cost / r.leads) * 100) / 100 : null,
        qualifiedCpl: r.qualified ? Math.round((r.cost / r.qualified) * 100) / 100 : null,
        conversionRate: r.leads ? Math.round((r.qualified / r.leads) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.leads - a.leads);

    const totalCost = rows.reduce((a, b) => a + b.cost, 0);
    const totalLeads = rows.reduce((a, b) => a + b.leads, 0);
    const totalQualified = rows.reduce((a, b) => a + b.qualified, 0);
    return {
      days: Number(days) || 30,
      rows,
      total: {
        cost: Math.round(totalCost * 100) / 100,
        leads: totalLeads,
        qualified: totalQualified,
        cpl: totalLeads ? Math.round((totalCost / totalLeads) * 100) / 100 : null,
        qualifiedCpl: totalQualified ? Math.round((totalCost / totalQualified) * 100) / 100 : null,
      },
    };
  }

  private toChannelCostView(r: ChannelCost) {
    return { ...r, amount: Number(r.amount) || 0 };
  }

  /* ==================== 线上获客表单 ==================== */

  async createForm(
    dto: {
      title: string;
      teamId?: number;
      description?: string;
      fields?: any[];
      utmSource?: string;
      utmMedium?: string;
      utmCampaign?: string;
      landingUrl?: string;
      businessDesc?: string;
    },
    operator?: { userId?: number; userName?: string },
  ) {
    // AI 智能表单建议：根据业务描述自动设计字段 / 标题 / 引导文案
    let aiSug: { title?: string; description?: string; fields?: any[] } | null = null;
    if (dto.businessDesc) {
      aiSug = await this.aiFormSuggestions(dto.businessDesc).catch(() => null);
    }
    const formKey = `f_${randomBytes(6).toString('hex')}`;
    const saved = await this.forms.save(
      this.forms.create({
        formKey,
        teamId: dto.teamId ?? null,
        title: dto.title || aiSug?.title || '未命名获客表单',
        description: dto.description ?? aiSug?.description ?? null,
        fields: dto.fields
          ? JSON.stringify(dto.fields)
          : aiSug?.fields
            ? JSON.stringify(aiSug.fields)
            : null,
        utmSource: dto.utmSource ?? null,
        utmMedium: dto.utmMedium ?? null,
        utmCampaign: dto.utmCampaign ?? null,
        status: 'active',
        landingUrl: dto.landingUrl ?? null,
        createdBy: operator?.userName || null,
      }),
    );
    return this.toFormView(saved);
  }

  async listForms(teamId?: number) {
    const qb = this.forms.createQueryBuilder('f');
    if (teamId) qb.andWhere('f.teamId = :tid', { tid: teamId });
    const rows = await qb.orderBy('f.id', 'DESC').getMany();
    return rows.map((r) => this.toFormView(r));
  }

  async getForm(key: string, teamId?: number) {
    const numeric = Number.isFinite(Number(key));
    const row = await this.forms.findOne({
      where: numeric ? { id: Number(key) } : { formKey: key },
    });
    if (!row) throw new NotFoundException('表单不存在');
    // 按 ID 读取（后台详情）时做团队校验；按 formKey 读取（公开落地页）不做团队限制
    if (numeric && teamId && row.teamId && Number(row.teamId) !== Number(teamId)) {
      throw new NotFoundException('表单不存在');
    }
    return this.toFormView(row);
  }

  async updateForm(id: number, dto: any, teamId?: number) {
    const row = await this.forms.findOne({ where: { id } });
    if (!row) throw new NotFoundException('表单不存在');
    if (teamId && row.teamId !== teamId) throw new NotFoundException('表单不存在');
    if (dto.title !== undefined) row.title = dto.title;
    if (dto.description !== undefined) row.description = dto.description;
    if (dto.fields !== undefined) row.fields = JSON.stringify(dto.fields);
    if (dto.utmSource !== undefined) row.utmSource = dto.utmSource;
    if (dto.utmMedium !== undefined) row.utmMedium = dto.utmMedium;
    if (dto.utmCampaign !== undefined) row.utmCampaign = dto.utmCampaign;
    if (dto.landingUrl !== undefined) row.landingUrl = dto.landingUrl;
    if (dto.status !== undefined) row.status = dto.status;
    const saved = await this.forms.save(row);
    return this.toFormView(saved);
  }

  async removeForm(id: number, teamId?: number) {
    const row = await this.forms.findOne({ where: { id } });
    if (!row) throw new NotFoundException('表单不存在');
    if (teamId && row.teamId !== teamId) throw new NotFoundException('表单不存在');
    await this.forms.delete(id);
    return { id };
  }

  /** 公开提交（无需登录）：创建线索并归因到表单的 UTM / 团队 */
  async submitForm(
    formKey: string,
    dto: {
      contactName?: string;
      phone?: string;
      email?: string;
      utmSource?: string;
      utmMedium?: string;
      utmCampaign?: string;
      experimentId?: number;
      variantKey?: string;
    },
  ) {
    const form = await this.forms.findOne({ where: { formKey, status: 'active' } });
    if (!form) throw new NotFoundException('表单不存在或未启用');
    return this.createLead(
      {
        sourcePlatform: 'form',
        contactName: dto.contactName,
        phone: dto.phone,
        email: dto.email,
        teamId: form.teamId ?? undefined,
        utmSource: dto.utmSource ?? form.utmSource ?? null,
        utmMedium: dto.utmMedium ?? form.utmMedium ?? null,
        utmCampaign: dto.utmCampaign ?? form.utmCampaign ?? null,
        experimentId: dto.experimentId,
        variantKey: dto.variantKey,
      },
      { userName: 'form-submit' },
    );
  }

  /* ==================== 发布即获客 ==================== */

  async registerPublishedContent(dto: {
    contentId: number;
    teamId?: number;
    accountId?: number;
    platform: string;
    publishedTaskId?: number;
    title?: string;
    body?: string;
  }) {
    // 归一为 0：MySQL 唯一索引对 NULL 不生效，新数据不能再留 NULL，否则仍会重复登记
    const accountId = dto.accountId ?? 0;
    const where = { contentId: dto.contentId, accountId, platform: dto.platform };
    const existing = await this.published.findOne({ where });
    if (existing) return existing;
    const row = this.published.create({
      teamId: dto.teamId ?? null,
      contentId: dto.contentId,
      accountId,
      platform: dto.platform,
      publishedTaskId: dto.publishedTaskId ?? null,
      publishedAt: new Date(),
      status: 'active',
      leadCount: 0,
    });
    let saved: EngagementPublishedContent;
    try {
      saved = await this.published.save(row);
    } catch (err: any) {
      if (!this.isDuplicateError(err)) throw err;
      const dup = await this.published.findOne({ where });
      if (!dup) throw err;
      // 重复登记直接返回既有行，不重复跑 AI 预测，也不覆盖 leadCount
      return dup;
    }
    // AI 获客潜力预测（失败降级，不影响登记）
    const insight = await this.aiPublishPotential(dto.title, dto.body, dto.platform).catch(() => null);
    if (insight) {
      saved.aiPotential = insight.score ?? null;
      saved.aiReason = insight.reason ?? null;
      await this.published.save(saved);
    }
    return saved;
  }

  /** 内容 → 获客 看板：已发布内容的线索数（按内容聚合） */
  async acquisitionByContent(teamId?: number) {
    const qb = this.published.createQueryBuilder('p');
    if (teamId) {
      const tids = await this.teams.scopeIds(Number(teamId));
      qb.andWhere('p.teamId IN (:...tids)', { tids });
    }
    qb.orderBy('p.publishedAt', 'DESC').take(1000);
    const rows = await qb.getMany();
    const contentIds = rows.map((r) => r.contentId);
    const leadAgg = contentIds.length
      ? await this.leads
          .createQueryBuilder('l')
          .select('l.sourceContentId', 'contentId')
          .addSelect('COUNT(l.id)', 'cnt')
          .where('l.sourceContentId IN (:...ids)', { ids: contentIds })
          .groupBy('l.sourceContentId')
          .getRawMany()
      : [];
    const map = new Map(leadAgg.map((a) => [Number((a as any).contentId), Number((a as any).cnt)]));
    return rows.map((r) => ({ ...r, leadCount: map.get(r.contentId) || r.leadCount || 0 }));
  }

  private toFormView(r: LeadForm) {
    return {
      id: r.id,
      formKey: r.formKey,
      teamId: r.teamId,
      title: r.title,
      description: r.description,
      fields: r.fields ? JSON.parse(r.fields) : [],
      utmSource: r.utmSource,
      utmMedium: r.utmMedium,
      utmCampaign: r.utmCampaign,
      status: r.status,
      landingUrl: r.landingUrl,
      createdAt: r.createdAt,
    };
  }

  private toLeadView(r: Lead) {
    let tags: string[] = [];
    try {
      tags = r.aiTags ? JSON.parse(r.aiTags) : [];
    } catch {
      tags = [];
    }
    // 透传实体全部字段（含 aiScore / aiSummary / 归因链），aiTags 统一转数组供前端渲染
    return { ...r, aiTags: tags };
  }

  /* ==================== 获客 AI 智能化 ==================== */

  /** AI 线索意象评分 / 自动标签 / 画像（解析 JSON，失败返回 null 由调用方降级） */
  private async aiLeadInsight(lead: Lead): Promise<{ score?: number; tags?: string[]; summary?: string } | null> {
    try {
      const prompt = [
        '你是资深获客分析师。根据线索来源信息评估转化意向并产出画像。',
        `来源平台: ${lead.sourcePlatform}`,
        `渠道来源: ${lead.utmSource || '未知'} / 媒介: ${lead.utmMedium || '未知'} / 活动: ${lead.utmCampaign || '无'}`,
        `联系人: ${lead.contactName || '匿名'}`,
        `实验变体: ${lead.experimentId ? `${lead.experimentId}#${lead.variantKey}` : '无'}`,
        '只输出 JSON: {"score":0-100,"tags":["标签"],"summary":"一句话画像与跟进建议"}',
      ].join('\n');
      const res = await this.ai.invoke({ prompt, params: { temperature: 0.2, maxTokens: 200 } });
      const m = res.content.match(/\{[\s\S]*\}/);
      if (!m) return null;
      const obj = JSON.parse(m[0]);
      return {
        score: Number.isFinite(Number(obj.score)) ? Math.max(0, Math.min(100, Number(obj.score))) : undefined,
        tags: Array.isArray(obj.tags) ? obj.tags.map(String).slice(0, 8) : undefined,
        summary: typeof obj.summary === 'string' ? obj.summary.slice(0, 500) : undefined,
      };
    } catch {
      return null;
    }
  }

  /** AI 内容获客潜力预测（发布即获客） */
  private async aiPublishPotential(
    title?: string,
    body?: string,
    platform?: string,
  ): Promise<{ score?: number; reason?: string } | null> {
    try {
      const prompt = [
        '你是内容获客增长专家。预测该内容带来私信 / 留资线索的潜力。',
        `平台: ${platform || '未知'}`,
        `标题: ${title || '无'}`,
        `正文: ${(body || '').slice(0, 800)}`,
        '只输出 JSON: {"score":0-100,"reason":"简短理由"}',
      ].join('\n');
      const res = await this.ai.invoke({ prompt, params: { temperature: 0.2, maxTokens: 120 } });
      const m = res.content.match(/\{[\s\S]*\}/);
      if (!m) return null;
      const obj = JSON.parse(m[0]);
      return {
        score: Number.isFinite(Number(obj.score)) ? Math.max(0, Math.min(100, Number(obj.score))) : undefined,
        reason: typeof obj.reason === 'string' ? obj.reason.slice(0, 500) : undefined,
      };
    } catch {
      return null;
    }
  }

  /** AI 智能表单建议：根据业务描述生成字段 / 标题 / 引导文案 */
  private async aiFormSuggestions(
    businessDesc: string,
  ): Promise<{ title?: string; description?: string; fields?: any[] } | null> {
    try {
      const prompt = [
        '你是增长黑客。根据业务描述设计高转化留资表单。',
        `业务: ${(businessDesc || '').slice(0, 600)}`,
        '只输出 JSON: {"title":"表单标题","description":"一句话引导","fields":[{"name":"字段名","label":"显示名","type":"text|tel|email","required":true}]}',
      ].join('\n');
      const res = await this.ai.invoke({ prompt, params: { temperature: 0.4, maxTokens: 400 } });
      const m = res.content.match(/\{[\s\S]*\}/);
      if (!m) return null;
      const obj = JSON.parse(m[0]);
      const fields = Array.isArray(obj.fields)
        ? obj.fields
            .filter((f: any) => f && f.name)
            .map((f: any) => ({
              name: String(f.name),
              label: String(f.label || f.name),
              type: ['text', 'tel', 'email'].includes(f.type) ? f.type : 'text',
              required: !!f.required,
            }))
        : undefined;
      return {
        title: typeof obj.title === 'string' ? obj.title.slice(0, 128) : undefined,
        description: typeof obj.description === 'string' ? obj.description.slice(0, 500) : undefined,
        fields,
      };
    } catch {
      return null;
    }
  }

  /* ==================== 话术与规则 ==================== */

  async listRules(teamId?: number) {
    const qb = this.rules.createQueryBuilder('r').orderBy('r.id', 'ASC');
    // 团队隔离：包含全局规则（teamId 为空）与当前团队规则
    if (teamId) qb.andWhere('(r.teamId IS NULL OR r.teamId = :tid)', { tid: teamId });
    const rows = await qb.getMany();
    return rows.map((r) => ({
      id: r.id,
      teamId: r.teamId,
      intent: r.intent,
      intentLabel: INTENT_LABELS[r.intent] || r.intent,
      platform: r.platform,
      variants: this.parseVariants(r.variants),
      autoReply: r.autoReply,
      frequency: this.parseFrequency(r.frequency),
      enabled: r.enabled,
    }));
  }

  async createRule(dto: CreateRuleDto) {
    if (dto.variants.length < 3) throw new BadRequestException('同一意图至少维护 3 个话术变体，降低重复度');
    const row = this.rules.create({
      teamId: dto.teamId ?? null,
      intent: dto.intent,
      platform: dto.platform || '*',
      variants: JSON.stringify(dto.variants),
      autoReply: dto.autoReply ?? false,
      frequency: JSON.stringify(dto.frequency || DEFAULT_FREQUENCY),
      enabled: true,
    });
    return this.rules.save(row);
  }

  async updateRule(id: number, dto: UpdateRuleDto) {
    const row = await this.rules.findOne({ where: { id } });
    if (!row) throw new NotFoundException('规则不存在');
    if (dto.variants) {
      if (dto.variants.length < 3) throw new BadRequestException('同一意图至少维护 3 个话术变体');
      row.variants = JSON.stringify(dto.variants);
    }
    if (dto.autoReply !== undefined) row.autoReply = dto.autoReply;
    if (dto.frequency) row.frequency = JSON.stringify(dto.frequency);
    if (dto.enabled !== undefined) row.enabled = dto.enabled;
    return this.rules.save(row);
  }

  /** 话术 A/B 效果回流：按变体统计发送量 / 转化量 / 转化率 */
  async ruleStats(teamId?: number, days = 30) {
    const since = new Date();
    since.setDate(since.getDate() - Math.max(1, Number(days) || 30));
    const tids = teamId ? await this.teams.scopeIds(Number(teamId)) : undefined;

    const sentQb = this.comments
      .createQueryBuilder('c')
      .select('c.replyRuleId', 'ruleId')
      .addSelect('c.replyVariantIndex', 'variantIndex')
      .addSelect('COUNT(*)', 'sent')
      .where('c.replyRuleId IS NOT NULL')
      .andWhere('c.createdAt >= :since', { since })
      .groupBy('c.replyRuleId')
      .addGroupBy('c.replyVariantIndex');
    if (tids) sentQb.andWhere('c.teamId IN (:...tids)', { tids });
    const sentRows = await sentQb.getRawMany();

    const convQb = this.comments
      .createQueryBuilder('c')
      .select('c.replyRuleId', 'ruleId')
      .addSelect('c.replyVariantIndex', 'variantIndex')
      .addSelect('COUNT(l.id)', 'converted')
      .innerJoin(Lead, 'l', 'l.sourceCommentId = c.id AND l.contactStatus = :q', { q: 'qualified' })
      .where('c.replyRuleId IS NOT NULL')
      .andWhere('c.createdAt >= :since', { since })
      .groupBy('c.replyRuleId')
      .addGroupBy('c.replyVariantIndex');
    if (tids) convQb.andWhere('c.teamId IN (:...tids)', { tids });
    const convRows = await convQb.getRawMany();

    const sentMap = new Map<string, number>();
    for (const r of sentRows) sentMap.set(`${(r as any).ruleId}:${(r as any).variantIndex}`, Number((r as any).sent) || 0);
    const convMap = new Map<string, number>();
    for (const r of convRows) convMap.set(`${(r as any).ruleId}:${(r as any).variantIndex}`, Number((r as any).converted) || 0);

    const ruleQb = this.rules.createQueryBuilder('r').orderBy('r.id', 'ASC');
    if (teamId) ruleQb.andWhere('(r.teamId IS NULL OR r.teamId = :tid)', { tid: teamId });
    const rules = await ruleQb.getMany();

    const rows = rules.map((r) => {
      const variants = this.parseVariants(r.variants).map((text, index) => {
        const key = `${r.id}:${index}`;
        const sent = sentMap.get(key) || 0;
        const converted = convMap.get(key) || 0;
        return {
          index,
          text,
          sent,
          converted,
          conversionRate: sent ? Math.round((converted / sent) * 1000) / 10 : 0,
        };
      });
      const totalSent = variants.reduce((a, b) => a + b.sent, 0);
      const totalConverted = variants.reduce((a, b) => a + b.converted, 0);
      const best = [...variants].sort((a, b) => b.conversionRate - a.conversionRate || b.converted - a.converted)[0];
      return {
        ruleId: r.id,
        intent: r.intent,
        intentLabel: INTENT_LABELS[r.intent] || r.intent,
        platform: r.platform,
        autoReply: r.autoReply,
        variants,
        totalSent,
        totalConverted,
        conversionRate: totalSent ? Math.round((totalConverted / totalSent) * 1000) / 10 : 0,
        bestVariantIndex: totalSent && best ? best.index : null,
      };
    });
    return { days: Number(days) || 30, rows };
  }

  /* ==================== 统计 ==================== */

  /** 获客漏斗：评论互动 → 私信会话 → 有效留资 → 线索转化 */
  async funnel(teamId?: number) {
    const tids = teamId ? await this.teams.scopeIds(Number(teamId)) : undefined;
    const where: any = tids ? { teamId: In(tids) } : {};
    const [commentCount, repliedCount, sessionCount, leadCount, qualifiedCount] = await Promise.all([
      this.comments.count({ where }),
      this.comments.count({ where: { ...where, replied: true } }),
      this.sessions.count({ where }),
      this.leads.count({ where }),
      this.leads.count({ where: { ...where, contactStatus: 'qualified' } }),
    ]);
    const highRisk = await this.comments.count({ where: { ...where, riskLevel: 'high' } });
    return {
      comments: commentCount,
      replied: repliedCount,
      sessions: sessionCount,
      leads: leadCount,
      qualified: qualifiedCount,
      highRisk,
    };
  }

  /** 某账号的频率使用情况；driver 暴露计数实现，线上可据此确认是否真的走 Redis */
  async frequencyStatus(accountId: number) {
    const [dayComment, dayDm, hourTouch] = await Promise.all([
      this.frequencyLimit(accountId, 'dayComment'),
      this.frequencyLimit(accountId, 'dayDm'),
      this.frequencyLimit(accountId, 'hourTouch'),
    ]);
    return { dayComment, dayDm, hourTouch, driver: this.freq.driver };
  }

  /* ==================== 内部 ==================== */

  private async matchRule(intent: string | null, platform: string): Promise<ReplyRule | null> {
    if (!intent) return null;
    const rows = await this.rules.find({ where: { intent, enabled: true } });
    const exact = rows.find((r) => r.platform === platform);
    return exact || rows.find((r) => r.platform === '*') || null;
  }

  /* ==================== 多租户校验（IDOR 防护） ==================== */

  /** 评论归属校验：分析 / 回复 / 升级接管都必须先过这里 */
  private async findComment(id: number, user?: RequestUser, message = '无权访问其他团队的评论'): Promise<EngagementComment> {
    const row = await this.comments.findOne({ where: { id } });
    if (!row) throw new NotFoundException('评论不存在');
    await assertTeam(user, row.teamId, this.teams, message);
    return row;
  }

  /** 会话归属校验：私信列表 / 发送 / 分配 / 转线索 */
  private async findSession(id: number, user?: RequestUser, message = '无权访问其他团队的会话'): Promise<EngagementSession> {
    const row = await this.sessions.findOne({ where: { id } });
    if (!row) throw new NotFoundException('会话不存在');
    await assertTeam(user, row.teamId, this.teams, message);
    return row;
  }

  /** 线索归属校验 */
  private async findLead(id: number, user?: RequestUser, message = '无权访问其他团队的线索'): Promise<Lead> {
    const row = await this.leads.findOne({ where: { id } });
    if (!row) throw new NotFoundException('线索不存在');
    await assertTeam(user, row.teamId, this.teams, message);
    return row;
  }

  /** 读取频率上限与当前用量（只读，不占用配额），供「话术与规则」页展示 */
  private async frequencyLimit(accountId: number, type: keyof typeof DEFAULT_FREQUENCY) {
    const limit = await this.resolveFrequencyLimit(type);
    const { key } = this.frequencyKey(accountId, type);
    const used = await this.freq.usage(key);
    return { allowed: used < limit, used, limit, driver: this.freq.driver };
  }

  /** 检查并占用一次配额（原子）：回复 / 私信执行前调用，避免多实例并发超发 */
  private async consumeFrequency(accountId: number, type: keyof typeof DEFAULT_FREQUENCY) {
    const limit = await this.resolveFrequencyLimit(type);
    const { key, ttlMs } = this.frequencyKey(accountId, type);
    return this.freq.consume(key, limit, ttlMs);
  }

  private async resolveFrequencyLimit(type: keyof typeof DEFAULT_FREQUENCY): Promise<number> {
    const rows = await this.rules.find({ where: { enabled: true } });
    let limit = DEFAULT_FREQUENCY[type];
    for (const r of rows) {
      const f = this.parseFrequency(r.frequency);
      if (f?.[type]) limit = Math.min(limit, Number(f[type]));
    }
    return Math.max(0, limit);
  }

  /**
   * 按服务器本地自然日 / 自然小时分桶（与 DB +08:00 一致）。
   * 旧实现用 toISOString() 的 UTC 日期，线上「日」会到早上 8 点才切换，属真实缺陷。
   */
  private frequencyKey(accountId: number, type: string): { key: string; ttlMs: number } {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const hourly = type === 'hourTouch';
    const bucket = hourly ? `${day} ${pad(d.getHours())}` : day;
    const end = new Date(d);
    if (hourly) end.setMinutes(59, 59, 999);
    else end.setHours(23, 59, 59, 999);
    return {
      key: `freq:${accountId}:${bucket}:${type}`,
      ttlMs: Math.max(1000, end.getTime() - Date.now() + 1000),
    };
  }

  /** MySQL 唯一键冲突：并发采集下「先查后插」仍可能撞，统一按「已存在」处理 */
  private isDuplicateError(err: any): boolean {
    return err?.code === 'ER_DUP_ENTRY' || err?.errno === 1062 || /duplicate entry/i.test(String(err?.message || ''));
  }

  private parseVariants(raw: string): string[] {
    try {
      const arr = JSON.parse(raw || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  private parseFrequency(raw: string): Record<string, number> | null {
    try {
      return JSON.parse(raw || 'null');
    } catch {
      return null;
    }
  }

  private toCommentView(r: EngagementComment) {
    return {
      id: r.id,
      teamId: r.teamId,
      accountId: r.accountId,
      platform: r.platform,
      platformCommentId: r.platformCommentId,
      contentText: r.contentText,
      authorName: r.authorName,
      sourceContentId: r.sourceContentId,
      intent: r.intent,
      intentLabel: r.intent ? INTENT_LABELS[r.intent] || r.intent : null,
      riskLevel: r.riskLevel,
      decision: r.decision,
      hitRule: r.hitRule,
      replied: r.replied,
      replyText: r.replyText,
      repliedAt: r.repliedAt,
      escalated: r.escalated,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };
  }
}
