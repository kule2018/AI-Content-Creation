import { BadRequestException, forwardRef, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';
import { Content } from './entities/content.entity';
import { ContentVersion } from './entities/content-version.entity';
import { GenerationTask } from './entities/generation-task.entity';
import { ContentVersionQueryDto } from './dto/content-version.dto';
import {
  AutoDraftDto,
  CreateContentDto,
  CreateGenerationTaskDto,
  GenerateContentDto,
  ReviewContentDto,
  ReviseContentDto,
  SuggestAssetsDto,
  UpdateContentDto,
} from './dto/content.dto';
import { AiService } from '../ai/ai.service';
import { PromptService } from '../prompt/prompt.service';
import { AssetsService } from '../assets/assets.service';
import { AuditService } from '../common/audit/audit.service';
import { PageQueryDto, toPageResult, toSkipTake } from '../common/pagination';
import { QUEUE_GENERATION, TASK_QUEUE, type TaskQueue } from '../scheduler/task-queue';
import { EventsService } from '../gateway/events.service';
import { TeamsService } from '../auth/teams.service';
import { assertTeam } from '../auth/tenant';
import { SensitiveWordService } from '../compliance/sensitive-word.service';
import { MediaModerationService } from '../compliance/media-moderation.service';
import { KnowledgeService } from '../knowledge/knowledge.service';
import { RenderService } from '../render/render.service';
import { OpenApiService } from '../openapi/open-api.service';
import type { RequestUser } from '../auth/jwt.strategy';

/** 团队默认最低修改率（%），可在审核时覆盖 */
const DEFAULT_MIN_EDIT_RATIO = 60;

/** 档期冲突检测阈值 */
const SCHEDULE_WINDOW_MINUTES = 120; // 同一时间窗（±2h）内已有排期 → 撞期（conflict）
const DAILY_SCHEDULE_LIMIT = 5; // 同一天排期达到该数量 → 密集警告（warning）

/** 单条内容的档期冲突 */
export interface ScheduleConflict {
  contentId: number;
  title: string;
  scheduledPublishAt: string;
  level: 'conflict' | 'warning' | 'ok';
  reason?: 'time-overlap' | 'daily-dense' | 'past' | 'none';
  conflictsWith?: { id: number; title: string; scheduledPublishAt: string }[];
}

/**
 * 创作台与审核工作流。
 *
 * 合规设计（对齐「AI 辅助而非替代」）：
 *  - AI 只产出初稿，落库为 aiRawVersion；
 *  - 人工每次修改都重算 editRatio（与 AI 原稿的差异占比）；
 *  - 审核通过前校验 editRatio ≥ 下限（默认 60%），未达标不允许进入发布队列。
 */
@Injectable()
export class ContentService {
  private readonly logger = new Logger(ContentService.name);

  constructor(
    @InjectRepository(Content) private readonly repo: Repository<Content>,
    @InjectRepository(ContentVersion) private readonly vRepo: Repository<ContentVersion>,
    @InjectRepository(GenerationTask) private readonly genRepo: Repository<GenerationTask>,
    @Inject(TASK_QUEUE) private readonly queue: TaskQueue,
    private readonly ai: AiService,
    private readonly prompt: PromptService,
    private readonly assets: AssetsService,
    private readonly audit: AuditService,
    private readonly events: EventsService,
    private readonly teams: TeamsService,
    private readonly words: SensitiveWordService,
    private readonly media: MediaModerationService,
    private readonly knowledge: KnowledgeService,
    @Inject(forwardRef(() => OpenApiService)) private readonly openApi: OpenApiService,
    private readonly render: RenderService,
  ) {}

  /* ==================== 内容 ==================== */

  async list(query: PageQueryDto & { reviewStatus?: string; teamId?: number; tags?: string[] }) {
    const qb = this.repo.createQueryBuilder('c');
    if (query.keyword) {
      qb.andWhere(
        new Brackets((w) => {
          w.where('c.title LIKE :kw', { kw: `%${query.keyword}%` }).orWhere('c.body LIKE :kw', {
            kw: `%${query.keyword}%`,
          });
        }),
      );
    }
    if (query.reviewStatus) {
      // 显式筛选「已删除」时才包含回收内容，其余情况默认排除（软删不可见）
      qb.andWhere('c.reviewStatus = :rs', { rs: query.reviewStatus });
    } else {
      qb.andWhere("c.reviewStatus <> 'deleted'");
    }
    if (query.tags?.length) {
      // 标签规范化后存为小写 JSON 数组，按 "tag" 子串精确匹配（LIKE）
      for (const t of query.tags) {
        qb.andWhere('c.tags LIKE :tag', { tag: `%"${(t || '').trim().toLowerCase()}"%` });
      }
    }
    // 多租户：父团队可见自身与全部子孙团队的数据
    if (query.teamId) {
      const tids = await this.teams.scopeIds(Number(query.teamId));
      qb.andWhere('c.teamId IN (:...tids)', { tids });
    }
    const { skip, take } = toSkipTake(query);
    const [rows, total] = await qb.orderBy('c.id', 'DESC').skip(skip).take(take).getManyAndCount();
    return toPageResult(rows.map((r) => this.toView(r)), total, query);
  }

  async detail(id: number, user?: RequestUser) {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('内容不存在');
    // IDOR 防护：不能靠猜 ID 跨团队读取
    await assertTeam(user, row.teamId, this.teams, '无权查看其他团队的内容');
    return this.toView(row);
  }

  /**
   * 软删：置 reviewStatus='deleted' 使其从默认列表消失（免迁移、可数据库级恢复）。
   * 注意：已排期/进行中的发布任务仍可能持有该 contentId；createFromContent 已禁止
   * 对非 approved 内容新建发布，故删后不会再派生新任务，存量任务执行时由发布服务自行处理。
   */
  async remove(id: number, operator?: { userId?: number; userName?: string }, user?: RequestUser) {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('内容不存在');
    await assertTeam(user, row.teamId, this.teams, '无权删除其他团队的内容');
    row.reviewStatus = 'deleted';
    await this.repo.save(row);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'content.delete',
      targetType: 'content',
      targetId: id,
      detail: { title: row.title },
    });
    return { id };
  }

  /** 批量删除：逐条走软删（含租户校验），单条失败不影响其余 */
  async batchRemove(ids: number[], operator?: { userId?: number; userName?: string }, user?: RequestUser) {
    const succeeded: number[] = [];
    const failed: { id: number; reason: string }[] = [];
    for (const id of ids) {
      try {
        await this.remove(id, operator, user);
        succeeded.push(id);
      } catch (e: any) {
        failed.push({ id, reason: e?.message || '删除失败' });
      }
    }
    return { succeeded, failed };
  }

  /** 回收站恢复：仅对已软删内容生效，恢复到「草稿」供重新编辑/送审 */
  async restore(id: number, operator?: { userId?: number; userName?: string }, user?: RequestUser) {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('内容不存在');
    await assertTeam(user, row.teamId, this.teams, '无权恢复其他团队的内容');
    if (row.reviewStatus !== 'deleted') throw new BadRequestException('仅回收站内的内容可恢复');
    row.reviewStatus = 'draft';
    row.reviewNote = null;
    await this.repo.save(row);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'content.restore',
      targetType: 'content',
      targetId: id,
      detail: { title: row.title },
    });
    return { id };
  }

  /** 批量恢复 */
  async batchRestore(ids: number[], operator?: { userId?: number; userName?: string }, user?: RequestUser) {
    const succeeded: number[] = [];
    const failed: { id: number; reason: string }[] = [];
    for (const id of ids) {
      try {
        await this.restore(id, operator, user);
        succeeded.push(id);
      } catch (e: any) {
        failed.push({ id, reason: e?.message || '恢复失败' });
      }
    }
    return { succeeded, failed };
  }

  /** 彻底删除：仅回收站内内容可操作，物理移除记录（不可撤销） */
  async purge(id: number, operator?: { userId?: number; userName?: string }, user?: RequestUser) {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('内容不存在');
    await assertTeam(user, row.teamId, this.teams, '无权删除其他团队的内容');
    if (row.reviewStatus !== 'deleted') throw new BadRequestException('仅回收站内的内容可彻底删除');
    await this.repo.remove(row);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'content.purge',
      targetType: 'content',
      targetId: id,
      detail: { title: row.title },
    });
    return { id };
  }

  /** 批量彻底删除 */
  async batchPurge(ids: number[], operator?: { userId?: number; userName?: string }, user?: RequestUser) {
    const succeeded: number[] = [];
    const failed: { id: number; reason: string }[] = [];
    for (const id of ids) {
      try {
        await this.purge(id, operator, user);
        succeeded.push(id);
      } catch (e: any) {
        failed.push({ id, reason: e?.message || '彻底删除失败' });
      }
    }
    return { succeeded, failed };
  }

  /** 内容统计（多租户隔离）：总数 + 按审核状态分布 */
  async stats(teamId?: number) {
    const qb = this.repo.createQueryBuilder('c');
    if (teamId) {
      const tids = await this.teams.scopeIds(Number(teamId));
      qb.andWhere('c.teamId IN (:...tids)', { tids });
    }
    const rows = await qb.select('c.reviewStatus', 'rs').addSelect('COUNT(*)', 'c').groupBy('c.reviewStatus').getRawMany();
    const byReviewStatus: Record<string, number> = {};
    let total = 0;
    for (const r of rows) {
      byReviewStatus[r.rs] = Number(r.c);
      total += Number(r.c);
    }
    return { total, byReviewStatus };
  }

  /**
   * 内容日历：按团队、按月份聚合排期内容。
   * 返回 { 'YYYY-MM-DD': ContentView[], ... , unscheduled: [...] }，前端直接按日渲染。
   */
  async calendar(query: { month?: string; teamId?: number }) {
    const qb = this.repo.createQueryBuilder('c');
    if (query.teamId) {
      const tids = await this.teams.scopeIds(Number(query.teamId));
      qb.andWhere('c.teamId IN (:...tids)', { tids });
    }
    if (query.month && /^\d{4}-\d{2}$/.test(query.month)) {
      const y = Number(query.month.slice(0, 4));
      const m = Number(query.month.slice(5, 7)) - 1;
      const start = `${query.month}-01`;
      const endY = m === 11 ? y + 1 : y;
      const endM = m === 11 ? 1 : m + 2;
      const end = `${endY}-${String(endM).padStart(2, '0')}-01`;
      qb.andWhere('c.scheduledPublishAt >= :s AND c.scheduledPublishAt < :e', { s: start, e: end });
    }
    const rows = await qb.orderBy('c.scheduledPublishAt', 'ASC').getMany();
    const days: Record<string, any[]> = {};
    for (const r of rows) {
      const key = r.scheduledPublishAt ? r.scheduledPublishAt.toISOString().slice(0, 10) : 'unscheduled';
      if (!days[key]) days[key] = [];
      days[key].push(this.toView(r));
    }
    return days;
  }

  /**
   * 档期冲突检测：判断某条内容排到 scheduledPublishAt 是否会与既有排期冲突。
   * 规则（不依赖账号 / 平台，因为内容实体只持有时间 + 团队）：
   *  - 过期排期（< 当前时间）→ warning(past)；
   *  - 同一时间窗（±SCHEDULE_WINDOW_MINUTES）内已有其它排期 → conflict(time-overlap)；
   *  - 同一天排期数量达到 DAILY_SCHEDULE_LIMIT → warning(daily-dense)。
   * 返回 null 表示无冲突（ok）。
   */
  async detectConflicts(
    scheduledPublishAt: Date | null,
    excludeId?: number,
    teamId?: number,
  ): Promise<ScheduleConflict | null> {
    if (!scheduledPublishAt) return null;
    if (scheduledPublishAt.getTime() < Date.now()) {
      return {
        contentId: excludeId ?? 0,
        title: '',
        scheduledPublishAt: scheduledPublishAt.toISOString(),
        level: 'warning',
        reason: 'past',
      };
    }
    const dayStart = new Date(
      scheduledPublishAt.getFullYear(),
      scheduledPublishAt.getMonth(),
      scheduledPublishAt.getDate(),
    );
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
    const qb = this.repo
      .createQueryBuilder('c')
      .where('c.scheduledPublishAt >= :s AND c.scheduledPublishAt < :e', { s: dayStart, e: dayEnd });
    if (teamId) qb.andWhere('c.teamId = :tid', { tid: teamId });
    if (excludeId) qb.andWhere('c.id != :x', { x: excludeId });
    const sameDay = await qb.getMany();
    const windowMs = SCHEDULE_WINDOW_MINUTES * 60 * 1000;
    const overlaps = sameDay.filter(
      (o) => Math.abs(o.scheduledPublishAt.getTime() - scheduledPublishAt!.getTime()) <= windowMs,
    );
    const dailyDense = sameDay.length + 1 >= DAILY_SCHEDULE_LIMIT;
    const conflictsWith = overlaps.map((o) => ({
      id: o.id,
      title: o.title,
      scheduledPublishAt: o.scheduledPublishAt.toISOString(),
    }));
    if (conflictsWith.length) {
      return {
        contentId: excludeId ?? 0,
        title: '',
        scheduledPublishAt: scheduledPublishAt.toISOString(),
        level: 'conflict',
        reason: 'time-overlap',
        conflictsWith,
      };
    }
    if (dailyDense) {
      return {
        contentId: excludeId ?? 0,
        title: '',
        scheduledPublishAt: scheduledPublishAt.toISOString(),
        level: 'warning',
        reason: 'daily-dense',
      };
    }
    return null;
  }

  /**
   * 整月档期冲突聚合：供内容日历按天高亮。
   * 返回每一条冲突（items）与按天级别摘要（days），日历渲染时直接读 days[date].level。
   */
  async conflictsByMonth(
    month: string,
    teamId?: number,
  ): Promise<{ month: string; items: ScheduleConflict[]; days: Record<string, { level: string; count: number }> }> {
    const qb = this.repo.createQueryBuilder('c').where('c.scheduledPublishAt IS NOT NULL');
    if (teamId) {
      const tids = await this.teams.scopeIds(Number(teamId));
      qb.andWhere('c.teamId IN (:...tids)', { tids });
    }
    if (month && /^\d{4}-\d{2}$/.test(month)) {
      const y = Number(month.slice(0, 4));
      const m = Number(month.slice(5, 7)) - 1;
      const start = `${month}-01`;
      const endY = m === 11 ? y + 1 : y;
      const endM = m === 11 ? 1 : m + 2;
      const end = `${endY}-${String(endM).padStart(2, '0')}-01`;
      qb.andWhere('c.scheduledPublishAt >= :s AND c.scheduledPublishAt < :e', { s: start, e: end });
    }
    const rows = await qb.orderBy('c.scheduledPublishAt', 'ASC').getMany();
    const items: ScheduleConflict[] = [];
    const days: Record<string, { level: string; count: number }> = {};
    for (const r of rows) {
      const key = r.scheduledPublishAt.toISOString().slice(0, 10);
      if (!days[key]) days[key] = { level: 'ok', count: 0 };
      days[key].count += 1;
      const conf = await this.detectConflicts(r.scheduledPublishAt, r.id, r.teamId ?? undefined);
      if (conf) {
        items.push({
          ...conf,
          contentId: r.id,
          title: r.title,
          scheduledPublishAt: r.scheduledPublishAt.toISOString(),
        });
        if (conf.level === 'conflict') days[key].level = 'conflict';
        else if (conf.level === 'warning' && days[key].level !== 'conflict') days[key].level = 'warning';
      }
    }
    return { month, items, days };
  }

  /**
   * 用 AI 生成初稿：渲染 Prompt 模板 → 调模型 → 落库为待审核。
   * AI 原稿与生成参数都留痕，便于复盘「哪条提示词产出了什么」。
   */
  async generate(dto: GenerateContentDto, operator?: { userId?: number; userName?: string }) {
    let prompt = dto.prompt || '';
    let templateId: number | null = null;
    if (dto.promptTemplateId) {
      const rendered = await this.prompt.render({ templateId: dto.promptTemplateId, variables: dto.variables });
      if (rendered.missing?.length) {
        throw new BadRequestException(`缺少必填变量：${rendered.missing.join('、')}`);
      }
      prompt = rendered.content;
      templateId = dto.promptTemplateId;
    }
    if (!prompt.trim()) throw new BadRequestException('请提供提示词或选择 Prompt 模板');

    // 品牌知识库：按主题/标题/提示词匹配，命中的事实块前置到 Prompt，减少模型编造
    let knowledgeIds: number[] = [];
    if (dto.useKnowledge !== false) {
      const ctx = await this.knowledge.buildContext(
        dto.teamId ?? null,
        [dto.topic, dto.title, prompt].filter(Boolean).join(' '),
        3,
      );
      if (ctx.text) {
        prompt = `${ctx.text}\n\n${prompt}`;
        knowledgeIds = ctx.ids;
      }
    }

    const result = await this.ai.invoke(
      { modelId: dto.modelId, modelKey: dto.modelKey, prompt },
      { teamId: dto.teamId, scene: 'content_generate', userId: operator?.userId, userName: operator?.userName },
    );

    const title = dto.title || this.firstLine(result.content) || 'AI 生成内容';
    const entity = this.repo.create({
      teamId: dto.teamId ?? null,
      title,
      body: result.content,
      aiRawVersion: result.content,
      promptTemplateId: templateId,
      aiModel: result.model,
      humanEdited: false,
      editRatio: 0,
      reviewStatus: 'pending',
      topic: dto.topic ?? null,
      createdBy: operator?.userName,
    });
    const saved = await this.repo.save(entity);
    await this.snapshot(saved, 'generate', operator);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'content.generate',
      targetType: 'content',
      targetId: saved.id,
      detail: { model: result.model, promptTemplateId: templateId, latencyMs: result.latencyMs, knowledgeIds },
    });
    return this.toView(saved);
  }

  /* ==================== 主题一键成稿 / 对话式改稿 / 自动配图 ==================== */

  /**
   * 主题一键成稿：主题进，正文 + 3 个候选标题 + 标签 + 配图建议出。
   * 落库为草稿（draft）：仍需人工修改并达到修改率下限才能提交审核，不做「AI 直接发布」。
   */
  async autoDraft(dto: AutoDraftDto, operator?: { userId?: number; userName?: string }, user?: RequestUser) {
    const topic = String(dto.topic || '').trim();
    if (!topic) throw new BadRequestException('请填写主题');
    const teamId = dto.teamId ?? user?.teamId ?? null;
    await assertTeam(user, teamId, this.teams, '无权为其他团队创建内容');

    const platformHint = dto.platform
      ? `目标平台：${dto.platform}（按其内容风格与读者习惯撰写）`
      : '目标平台：通用社交媒体';
    const tone = dto.tone?.trim() || '专业但不生硬';
    const lengthText = { short: '约 600 字', medium: '约 1000 字', long: '约 1600 字' }[dto.length || 'medium'];
    const keywords = (dto.keywords || []).map((k) => String(k).trim()).filter(Boolean);

    // 品牌知识库：命中则前置事实块，减少模型编造（与「AI 生成初稿」共用同一份知识库）
    let knowledgeIds: number[] = [];
    let knowledgeText = '';
    if (dto.useKnowledge !== false) {
      const ctx = await this.knowledge.buildContext(teamId, [topic, ...keywords].join(' '), 3);
      if (ctx.text) {
        knowledgeText = ctx.text;
        knowledgeIds = ctx.ids;
      }
    }

    const prompt = [
      '你是资深社交媒体内容编辑，请依据主题直接产出一篇可发布的中文文章。',
      '',
      `主题：${topic}`,
      platformHint,
      `语气：${tone}`,
      `篇幅：${lengthText}`,
      keywords.length ? `需要自然融入的关键词：${keywords.join('、')}` : '',
      knowledgeText ? `\n可引用的事实（来自品牌知识库，不要编造额外数据）：\n${knowledgeText}` : '',
      '',
      '输出要求（严格遵守）：',
      '1. 只输出一个 JSON 对象，不要用 Markdown 代码块包裹，也不要任何解释性文字。',
      '2. 字段：',
      '   - "title"：主标题，不超过 30 字，有信息量、不夸大',
      '   - "titles"：另外 2 个不同角度的备选标题（与主标题合计 3 个）',
      '   - "body"：正文，使用 Markdown 分段（可有小标题），不要重复标题',
      '   - "tags"：5-8 个内容标签，不带 # 号',
      '   - "summary"：一句话摘要，不超过 50 字',
      '3. 不要编造数据、奖项、引用或第三方评价。',
    ]
      .filter(Boolean)
      .join('\n');

    const result = await this.ai.invoke(
      { modelId: dto.modelId, modelKey: dto.modelKey, prompt, params: { temperature: 0.8 } },
      { teamId: teamId ?? undefined, scene: 'content_generate', userId: operator?.userId, userName: operator?.userName },
    );

    const parsed = this.parseJsonLoose(result.content) || {};
    const body = String(parsed.body || result.content || '').trim();
    if (!body) throw new BadRequestException('模型未返回正文，请更换模型或稍后重试');

    const titles = this.pickTitles(parsed, topic);
    const tags = this.normalizeTagList(parsed.tags?.length ? parsed.tags : keywords);

    const entity = this.repo.create({
      teamId,
      title: titles[0],
      body,
      aiRawVersion: body,
      aiModel: result.model,
      humanEdited: false,
      editRatio: 0,
      reviewStatus: 'draft',
      topic,
      tags: this.normalizeTags(tags),
      mediaType: dto.mediaType || 'text',
      createdBy: operator?.userName,
    });
    const saved = await this.repo.save(entity);

    // 自动配图：按模型产出的标签 + 主题检索素材库，命中理由一并返回，前端可一键引用
    const assets =
      dto.autoIllustrate === false
        ? []
        : await this.assets.recommend({
            tags,
            keywords: [topic, ...keywords],
            mediaType: dto.mediaType,
            teamId: teamId ?? undefined,
            limit: 6,
          });

    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'content.auto_draft',
      targetType: 'content',
      targetId: saved.id,
      detail: { topic, platform: dto.platform || null, model: result.model, latencyMs: result.latencyMs, knowledgeIds },
    });
    void this.openApi.trigger('content.created', this.toView(saved)).catch(() => undefined);

    return {
      content: this.toView(saved),
      titles,
      tags,
      summary: String(parsed.summary || '').slice(0, 100),
      assets,
      model: result.model,
      latencyMs: result.latencyMs,
    };
  }

  /**
   * 对话式改稿：润色 / 扩写 / 缩写 / 自定义指令，一次返回 3 个候选标题。
   * 默认只返回候选（apply=false），由用户确认后再落库，避免 AI 直接覆盖人工稿。
   */
  async revise(id: number, dto: ReviseContentDto, operator?: { userId?: number; userName?: string }, user?: RequestUser) {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('内容不存在');
    await assertTeam(user, row.teamId, this.teams, '无权修改其他团队的内容');
    if (row.reviewStatus === 'approved') throw new BadRequestException('已通过审核的内容不可再修改');
    if (row.reviewStatus === 'deleted') throw new BadRequestException('内容已在回收站，请先恢复');

    const actionText = {
      polish: '润色：保持原意与事实，优化表达、节奏与可读性，不要新增未提及的事实',
      expand: '扩写：补充细节、例子与可执行建议，篇幅增加约 50%，不要编造数据',
      shorten: '缩写：保留核心信息，压缩到原文约 60%，删掉重复与铺陈',
      custom: `按以下指令修改：${dto.instruction?.trim() || '优化表达'}`,
    }[dto.action];

    const history = (dto.history || [])
      .filter((h) => h && (h.role === 'user' || h.role === 'assistant') && String(h.content || '').trim())
      .slice(-6)
      .map((h) => `${h.role === 'user' ? '用户' : '助手'}：${String(h.content).slice(0, 1500)}`)
      .join('\n');

    const prompt = [
      '你是中文内容编辑，正在与用户协作改稿。',
      `标题：${row.title || '（未命名）'}`,
      `当前正文：\n"""\n${(row.body || '').slice(0, 6000)}\n"""`,
      history ? `\n对话历史：\n${history}` : '',
      `\n本次指令：${actionText}`,
      '',
      '输出要求（严格遵守）：',
      '1. 只输出一个 JSON 对象，不要用 Markdown 代码块包裹，不要解释。',
      '2. 字段："body"（修改后的完整正文，Markdown 分段）、"titles"（3 个候选标题，不同角度，≤30 字）、"note"（一句话说明本次改了什么）。',
    ]
      .filter(Boolean)
      .join('\n');

    const result = await this.ai.invoke(
      { modelId: dto.modelId, modelKey: dto.modelKey, prompt, params: { temperature: 0.7 } },
      { teamId: row.teamId ?? undefined, scene: 'content_revise', userId: operator?.userId, userName: operator?.userName },
    );

    const parsed = this.parseJsonLoose(result.content) || {};
    const body = String(parsed.body || '').trim() || String(result.content || '').trim();
    if (!body) throw new BadRequestException('模型未返回改写结果，请更换模型或稍后重试');
    const titles = this.pickTitles(parsed, row.topic || row.title || '');
    const note = String(parsed.note || '').slice(0, 200);

    let editRatio: number | null = null;
    let view: any = null;
    if (dto.apply) {
      row.body = body;
      if (row.aiRawVersion) {
        row.editRatio = this.editRatioOf(row.aiRawVersion, body);
        row.humanEdited = row.editRatio > 0;
      } else {
        row.humanEdited = true;
      }
      editRatio = row.editRatio;
      const saved = await this.repo.save(row);
      view = this.toView(saved);
      await this.audit.record({
        userId: operator?.userId,
        userName: operator?.userName,
        action: 'content.revise_apply',
        targetType: 'content',
        targetId: id,
        detail: { action: dto.action, editRatio, model: result.model },
      });
    } else {
      await this.audit.record({
        userId: operator?.userId,
        userName: operator?.userName,
        action: 'content.revise_preview',
        targetType: 'content',
        targetId: id,
        detail: { action: dto.action, model: result.model },
      });
    }

    return {
      body,
      titles,
      note,
      editRatio,
      applied: !!dto.apply,
      content: view,
      model: result.model,
      latencyMs: result.latencyMs,
    };
  }

  /** 自动配图：按内容标签 / 标题 / 显式关键词检索素材库，返回带命中理由的候选 */
  async suggestAssets(dto: SuggestAssetsDto, user?: RequestUser) {
    let tags = dto.tags || [];
    const keywords = (dto.keywords || []).map((k) => String(k).trim()).filter(Boolean);
    let mediaType = dto.mediaType;
    let teamId = dto.teamId ?? null;

    if (dto.contentId) {
      const row = await this.repo.findOne({ where: { id: dto.contentId } });
      if (!row) throw new NotFoundException('内容不存在');
      await assertTeam(user, row.teamId, this.teams, '无权为该内容推荐素材');
      if (teamId == null) teamId = row.teamId ?? null;
      mediaType = mediaType || row.mediaType;
      tags = tags.concat(this.parseTags(row.tags));
      if (row.title) keywords.push(row.title);
      if (row.topic) keywords.push(row.topic);
    }

    const items = await this.assets.recommend({
      tags,
      keywords,
      mediaType,
      teamId: teamId ?? undefined,
      limit: dto.limit,
    });
    return { items };
  }

  /** 宽松解析模型返回的 JSON：兼容 ```json 代码块与前后解释文字 */
  private parseJsonLoose(text: string): any | null {
    const raw = String(text || '').trim();
    if (!raw) return null;
    const candidates: string[] = [raw];
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced?.[1]) candidates.push(fenced[1].trim());
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start >= 0 && end > start) candidates.push(raw.slice(start, end + 1));
    for (const c of candidates) {
      try {
        const parsed = JSON.parse(c);
        if (parsed && typeof parsed === 'object') return parsed;
      } catch {
        /* 尝试下一种候选 */
      }
    }
    return null;
  }

  /** 从模型输出提取 3 个候选标题：去重、截断，不足时用主题补位，保证前端永远有 3 个可选 */
  private pickTitles(parsed: any, topic: string): string[] {
    const raw: string[] = [];
    if (parsed?.title) raw.push(String(parsed.title));
    if (Array.isArray(parsed?.titles)) raw.push(...parsed.titles.map((t: any) => String(t)));

    const seen = new Set<string>();
    const out: string[] = [];
    for (const t of raw) {
      const s = t.replace(/\s+/g, ' ').trim().replace(/^["'“”「」]+|["'“”「」]+$/g, '').slice(0, 60);
      if (!s || seen.has(s)) continue;
      seen.add(s);
      out.push(s);
      if (out.length === 3) break;
    }
    const base = (topic || '内容').slice(0, 24);
    for (const f of [`${base}：一文说清关键点`, `${base}的 3 个实操建议`, `${base}｜从入门到落地`]) {
      if (out.length >= 3) break;
      if (!seen.has(f)) {
        seen.add(f);
        out.push(f);
      }
    }
    return out.slice(0, 3);
  }

  /** 标签归一：任意输入 → 去重小写字符串数组（最多 8 个） */
  private normalizeTagList(input: any): string[] {
    const arr = Array.isArray(input) ? input : typeof input === 'string' ? input.split(/[,，、\s#]+/) : [];
    const clean = arr.map((t: any) => String(t || '').replace(/^#/, '').trim().toLowerCase()).filter(Boolean);
    return Array.from(new Set(clean)).slice(0, 8);
  }

  async create(
    dto: CreateContentDto,
    operator?: { userId?: number; userName?: string },
    user?: RequestUser,
  ) {
    const mediaType = dto.mediaType || 'text';
    this.assertMediaConsistency(mediaType, dto.assetIds);
    // assetIds 是弱引用（JSON），不校验就能把别家团队的素材挂到自己内容上并发布
    await this.assets.assertOwned(dto.assetIds || [], user);
    // 团队归属：非管理员一律落到自己团队，不能通过 body 里的 teamId 往别家写内容
    const teamId = dto.teamId ?? user?.teamId ?? null;
    await assertTeam(user, teamId, this.teams, '无权为其他团队创建内容');
    const entity = this.repo.create({
      teamId,
      title: dto.title,
      body: dto.body || '',
      topic: dto.topic ?? null,
      tags: this.normalizeTags(dto.tags),
      mediaType,
      assetIds: dto.assetIds?.length ? JSON.stringify(dto.assetIds) : null,
      reviewStatus: 'draft',
      createdBy: operator?.userName,
    });
    const saved = await this.repo.save(entity);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'content.create',
      targetType: 'content',
      targetId: saved.id,
    });
    await this.snapshot(saved, 'create', operator);
    // 内容创建事件：异步触发已订阅的 Webhook（失败不影响主流程）
    void this.openApi.trigger('content.created', this.toView(saved)).catch(() => undefined);
    return this.toView(saved);
  }

  /**
   * 更新正文：重算与 AI 原稿的差异（修改率），标记 humanEdited。
   * 这一步是「人工深度修改」的量化依据。
   */
  async update(
    id: number,
    dto: UpdateContentDto,
    operator?: { userId?: number; userName?: string },
    user?: RequestUser,
  ) {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('内容不存在');
    await assertTeam(user, row.teamId, this.teams, '无权修改其他团队的内容');
    if (row.reviewStatus === 'approved') throw new BadRequestException('已通过审核的内容不可再修改');

    // 媒体一致性：形态改成图片/视频/图文时，必须带了素材（含从库里继承的）
    const effectiveMediaType = dto.mediaType ?? row.mediaType ?? 'text';
    let effectiveAssets: number[] = [];
    if (dto.assetIds !== undefined) {
      effectiveAssets = dto.assetIds;
    } else {
      try {
        effectiveAssets = row.assetIds ? JSON.parse(row.assetIds) : [];
      } catch {
        effectiveAssets = [];
      }
    }
    this.assertMediaConsistency(effectiveMediaType, effectiveAssets);
    await this.assets.assertOwned(effectiveAssets, user);

    if (dto.title !== undefined) row.title = dto.title;
    if (dto.topic !== undefined) row.topic = dto.topic;
    if (dto.body !== undefined) {
      row.body = dto.body;
      if (row.aiRawVersion) {
        row.editRatio = this.editRatioOf(row.aiRawVersion, dto.body);
        row.humanEdited = row.editRatio > 0;
      }
    }
    if (dto.platformVariants !== undefined) row.platformVariants = JSON.stringify(dto.platformVariants || {});
    if (dto.mediaType !== undefined) row.mediaType = dto.mediaType;
    if (dto.assetIds !== undefined) row.assetIds = dto.assetIds.length ? JSON.stringify(dto.assetIds) : null;
    if (dto.tags !== undefined) row.tags = this.normalizeTags(dto.tags);
    if (dto.scheduledPublishAt !== undefined) {
      // 排期：传 ISO 字符串设置；传空串清除排期
      row.scheduledPublishAt = dto.scheduledPublishAt ? new Date(dto.scheduledPublishAt) : null;
    }

    const saved = await this.repo.save(row);
    if (dto.body !== undefined || dto.title !== undefined || dto.tags !== undefined || dto.platformVariants !== undefined) {
      await this.snapshot(saved, 'edit', operator);
    }
    const scheduleConflict = row.scheduledPublishAt
      ? await this.detectConflicts(row.scheduledPublishAt, saved.id, saved.teamId ?? undefined)
      : null;
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'content.update',
      targetType: 'content',
      targetId: id,
      detail: { editRatio: saved.editRatio, humanEdited: saved.humanEdited },
    });
    return Object.assign(this.toView(saved), { scheduleConflict });
  }

  /**
   * 审核：通过前校验修改率下限。
   * 未达标的 AI 稿不允许直接进入发布队列 —— 这是「AI 辅助而非替代」的硬卡口。
   */
  async review(
    id: number,
    dto: ReviewContentDto,
    operator?: { userId?: number; userName?: string },
    user?: RequestUser,
  ) {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('内容不存在');
    await assertTeam(user, row.teamId, this.teams, '无权审核其他团队的内容');

    // 状态机卡口：
    //  - 回收站内容必须先恢复，避免「删了再审核」绕过列表可见性；
    //  - 通过 / 驳回只能作用于「待审核」，不能跳过 submit 直接把草稿变成已通过
    //    （否则 draft → approved 会绕过提交阶段的违禁词与媒体合规前置检查）。
    if (row.reviewStatus === 'deleted') {
      throw new BadRequestException('回收站中的内容不可审核，请先从回收站恢复');
    }
    if (dto.action !== 'submit' && row.reviewStatus !== 'pending') {
      throw new BadRequestException(
        row.reviewStatus === 'approved'
          ? '内容已通过审核，无需重复审核'
          : '内容尚未提交审核，请先提交到审核队列',
      );
    }

    // 提交审核：草稿 / 已驳回 → 待审核。此步不校验修改率（审核时才卡口），
    // 但会先做违禁词前置拦截，避免明显违规内容进入审核队列。
    if (dto.action === 'submit') {
      if (row.reviewStatus === 'pending') throw new BadRequestException('内容已在审核队列中，请勿重复提交');
      if (row.reviewStatus === 'approved') throw new BadRequestException('内容已通过审核，可直接发布');
      let hasMedia = false;
      try {
        hasMedia = !!row.assetIds && JSON.parse(row.assetIds).length > 0;
      } catch {
        hasMedia = false;
      }
      if (!row.body?.trim() && !hasMedia) {
        throw new BadRequestException('正文与素材均为空，无法提交审核');
      }

      const text = `${row.title}\n${row.body}`;
      const hits = await this.words.match(text, { teamId: row.teamId });
      const high = hits.filter((h) => h.level === 'high').map((h) => h.word);
      if (high.length) {
        await this.audit.record({
          userId: operator?.userId,
          userName: operator?.userName,
          action: 'content.compliance_block',
          targetType: 'content',
          targetId: id,
          detail: { hits: hits.map((h) => h.word), high, stage: 'submit' },
        });
        throw new BadRequestException(`内容命中违禁词，无法提交审核：${high.join('、')}`);
      }

      // 媒体合规：图片鉴黄 / 视频抽帧 + OCR/ASR 判定为 block 的素材不允许进入审核队列。
      // 引擎不可用时只记提示（unsupported），不会假装通过，也不会无故拦下内容。
      let assetIdList: number[] = [];
      try {
        assetIdList = row.assetIds ? JSON.parse(row.assetIds) : [];
      } catch {
        assetIdList = [];
      }
      const mediaGuard = await this.media.guardAssets(assetIdList.map((v: any) => Number(v)));
      if (mediaGuard.blocked.length) {
        await this.audit.record({
          userId: operator?.userId,
          userName: operator?.userName,
          action: 'content.compliance_block',
          targetType: 'content',
          targetId: id,
          detail: { stage: 'submit-media', blocked: mediaGuard.blocked },
        });
        const detail = mediaGuard.blocked
          .map((b) => `素材 #${b.assetId}${b.labels.length ? `（${b.labels.join('、')}）` : ''}`)
          .join('；');
        throw new BadRequestException(`媒体审核未通过，无法提交审核：${detail}`);
      }

      const levels = Math.max(1, dto.approvalLevels ?? 1);
      row.reviewStatus = 'pending';
      row.approvalStep = 1;
      row.approvalLevels = levels;
      row.approvalChain = JSON.stringify([
        { step: 1, action: 'submit', reviewerId: null, reviewerName: operator?.userName || null, at: new Date().toISOString(), note: null },
      ]);
      row.reviewNote = hits.length ? `合规提醒：命中敏感词 ${hits.map((h) => h.word).join('、')}` : null;
      await this.repo.save(row);
      await this.audit.record({
        userId: operator?.userId,
        userName: operator?.userName,
        action: 'content.submit',
        targetType: 'content',
        targetId: id,
        detail: { editRatio: row.editRatio, hits: hits.map((h) => h.word) },
      });
      return this.toView(row);
    }

    if (dto.action === 'rejected') {
      row.reviewStatus = 'rejected';
      row.reviewNote = dto.note || null;
      row.reviewerId = operator?.userId ?? null;
      await this.repo.save(row);
      await this.audit.record({
        userId: operator?.userId,
        userName: operator?.userName,
        action: 'content.reject',
        targetType: 'content',
        targetId: id,
        detail: { note: dto.note },
      });
      return this.toView(row);
    }

    // 合规前置校验：命中敏感词库（含 high 级违禁词）直接拒绝，不进入发布队列
    const text = `${row.title}\n${row.body}`;
    const hits = await this.words.match(text, { teamId: row.teamId });
    if (hits.length) {
      const high = hits.filter((h) => h.level === 'high').map((h) => h.word);
      await this.audit.record({
        userId: operator?.userId,
        userName: operator?.userName,
        action: 'content.compliance_block',
        targetType: 'content',
        targetId: id,
        detail: { hits: hits.map((h) => h.word), high },
      });
      if (high.length) {
        throw new BadRequestException(`内容命中违禁词，已拦截：${high.join('、')}（不允许进入发布队列）`);
      }
      row.reviewNote = `合规提醒：命中敏感词 ${hits.map((h) => h.word).join('、')}`;
    }

    // 提交审核后素材仍可被编辑：通过时再跑一次媒体卡口，
    // 防止「提交时合规、之后替换成违规素材再通过」。审核结果有 12h 缓存，素材未变时几乎零成本。
    let approveAssetIds: number[] = [];
    try {
      approveAssetIds = row.assetIds ? JSON.parse(row.assetIds) : [];
    } catch {
      approveAssetIds = [];
    }
    if (!row.body?.trim() && !approveAssetIds.length) {
      throw new BadRequestException('正文与素材均为空，无法通过审核');
    }
    if (approveAssetIds.length) {
      const mediaGuard = await this.media.guardAssets(
        approveAssetIds.map((v: any) => Number(v)).filter((n) => Number.isFinite(n)),
      );
      if (mediaGuard.blocked.length) {
        await this.audit.record({
          userId: operator?.userId,
          userName: operator?.userName,
          action: 'content.compliance_block',
          targetType: 'content',
          targetId: id,
          detail: { stage: 'approve-media', blocked: mediaGuard.blocked },
        });
        const detail = mediaGuard.blocked
          .map((b) => `素材 #${b.assetId}${b.labels.length ? `（${b.labels.join('、')}）` : ''}`)
          .join('；');
        throw new BadRequestException(`媒体审核未通过，无法通过审核：${detail}`);
      }
    }

    const min = dto.minEditRatio ?? DEFAULT_MIN_EDIT_RATIO;
    // 只有 AI 生成稿才卡「人工修改率」；人工原创内容没有 AI 原稿，不应被 0% 误伤
    if (row.aiRawVersion && row.editRatio < min) {
      throw new BadRequestException(
        `修改率 ${row.editRatio}% 低于下限 ${min}%，请先由人工深度修改后再提交（AI 辅助而非替代）`,
      );
    }
    // 多级审批：未到最终级时推进到下一层级（仍 pending），到最终级才真正通过
    const chain = this.parseTagsChain(row.approvalChain);
    chain.push({
      step: row.approvalStep,
      action: 'approved',
      reviewerId: operator?.userId ?? null,
      reviewerName: operator?.userName || null,
      at: new Date().toISOString(),
      note: dto.note || null,
    });
    if (row.approvalStep < row.approvalLevels) {
      row.approvalStep = row.approvalStep + 1;
      row.reviewStatus = 'pending';
      row.reviewNote = `已通过第 ${row.approvalStep - 1} 级（共 ${row.approvalLevels} 级），进入第 ${row.approvalStep} 级审核`;
    } else {
      row.reviewStatus = 'approved';
      row.reviewNote = dto.note || null;
    }
    row.reviewerId = operator?.userId ?? null;
    row.approvalChain = JSON.stringify(chain);
    await this.repo.save(row);
    if (row.reviewStatus === 'approved') await this.snapshot(row, 'approved', operator);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'content.approve',
      targetType: 'content',
      targetId: id,
      detail: { editRatio: row.editRatio, min },
    });
    return this.toView(row);
  }

  /* ==================== 版本历史 ==================== */

  /**
   * 落一条版本快照；快照失败只告警，绝不冒泡影响主流程（创作台的核心写操作不能被版本记录拖垮）。
   * 单内容快照保留最近 50 条，超出删最旧，避免无限增长。
   */
  private async snapshot(
    content: Content,
    type: string,
    operator?: { userId?: number; userName?: string },
    note?: string,
  ): Promise<void> {
    try {
      const v = await this.vRepo.save(
        this.vRepo.create({
          contentId: content.id,
          teamId: content.teamId ?? null,
          title: content.title,
          body: content.body,
          tags: content.tags ?? null,
          assetIds: content.assetIds ?? null,
          mediaType: content.mediaType || 'text',
          platformVariants: content.platformVariants ?? null,
          snapshotType: type,
          note: note ?? null,
          createdBy: operator?.userName ?? content.createdBy ?? null,
          createdByUser: operator?.userId ?? null,
        }),
      );
      const CAP = 50;
      const count = await this.vRepo.count({ where: { contentId: content.id } });
      if (count > CAP) {
        const over = await this.vRepo.find({
          where: { contentId: content.id },
          order: { id: 'ASC' },
          take: count - CAP,
        });
        if (over.length) await this.vRepo.delete(over.map((o) => o.id));
      }
      void v;
    } catch (err: any) {
      this.logger.warn(`内容 #${content.id} 版本快照失败（不影响主流程）：${err?.message || err}`);
    }
  }

  async listVersions(id: number, query: ContentVersionQueryDto, user?: RequestUser) {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('内容不存在');
    await assertTeam(user, row.teamId, this.teams, '无权查看其他团队的内容版本');
    const qb = this.vRepo.createQueryBuilder('v').where('v.contentId = :cid', { cid: id });
    if (query.type) qb.andWhere('v.snapshotType = :t', { t: query.type });
    const { skip, take } = toSkipTake(query);
    const [rows, total] = await qb.orderBy('v.id', 'DESC').skip(skip).take(take).getManyAndCount();
    return toPageResult(
      rows.map((r) => this.toVersionView(r)),
      total,
      query,
    );
  }

  async getVersion(id: number, vid: number, user?: RequestUser) {
    const v = await this.vRepo.findOne({ where: { id: vid, contentId: id } });
    if (!v) throw new NotFoundException('版本不存在');
    const content = await this.repo.findOne({ where: { id } });
    await assertTeam(user, content?.teamId ?? null, this.teams, '无权查看其他团队的内容版本');
    return this.toVersionView(v);
  }

  /** 恢复历史版本到当前内容（已通过审核的内容不可回退，避免绕过审核） */
  async restoreVersion(
    id: number,
    vid: number,
    operator?: { userId?: number; userName?: string },
    user?: RequestUser,
  ) {
    const v = await this.vRepo.findOne({ where: { id: vid, contentId: id } });
    if (!v) throw new NotFoundException('版本不存在');
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('内容不存在');
    await assertTeam(user, row.teamId, this.teams, '无权操作其他团队的内容');
    if (row.reviewStatus === 'approved') {
      throw new BadRequestException('已通过审核的内容不可回退版本，请先撤回或新建内容');
    }
    row.title = v.title;
    row.body = v.body;
    if (v.tags !== undefined) row.tags = v.tags;
    if (v.assetIds !== undefined) row.assetIds = v.assetIds;
    if (v.mediaType) row.mediaType = v.mediaType;
    if (v.platformVariants !== undefined) row.platformVariants = v.platformVariants;
    if (row.aiRawVersion) {
      row.editRatio = this.editRatioOf(row.aiRawVersion, v.body);
      row.humanEdited = row.editRatio > 0;
    }
    const saved = await this.repo.save(row);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'content.restore',
      targetType: 'content',
      targetId: id,
      detail: { versionId: vid },
    });
    await this.snapshot(saved, 'restore', operator, `恢复自版本 #${vid}`);
    return this.toView(saved);
  }

  async deleteVersion(id: number, vid: number, user?: RequestUser) {
    const v = await this.vRepo.findOne({ where: { id: vid, contentId: id } });
    if (!v) throw new NotFoundException('版本不存在');
    const content = await this.repo.findOne({ where: { id } });
    await assertTeam(user, content?.teamId ?? null, this.teams, '无权操作其他团队的内容版本');
    await this.vRepo.delete(vid);
    return { id: vid };
  }

  private toVersionView(r: ContentVersion) {
    const parseArr = (raw?: string) => (raw ? JSON.parse(raw) : []);
    return {
      id: r.id,
      snapshotType: r.snapshotType,
      title: r.title,
      body: r.body,
      tags: parseArr(r.tags),
      assetIds: parseArr(r.assetIds),
      mediaType: r.mediaType,
      platformVariants: r.platformVariants ? JSON.parse(r.platformVariants) : null,
      note: r.note,
      createdBy: r.createdBy,
      createdAt: r.createdAt,
    };
  }

  /* ==================== 生成任务（视频 / 文本） ==================== */

  async listGenerations(query: PageQueryDto & { type?: string; status?: string; teamId?: number }) {
    const qb = this.genRepo.createQueryBuilder('g');
    if (query.type) qb.andWhere('g.type = :t', { t: query.type });
    if (query.status) qb.andWhere('g.status = :s', { s: query.status });
    if (query.keyword) qb.andWhere('g.prompt LIKE :kw', { kw: `%${query.keyword}%` });
    // 多租户：提示词与生成结果属于商业机密，必须按团队隔离（父团队可见子孙团队）
    if (query.teamId) {
      const tids = await this.teams.scopeIds(Number(query.teamId));
      qb.andWhere('g.teamId IN (:...tids)', { tids });
    }
    const { skip, take } = toSkipTake(query);
    const [rows, total] = await qb.orderBy('g.id', 'DESC').skip(skip).take(take).getManyAndCount();
    return toPageResult(rows.map((r) => this.toGenView(r)), total, query);
  }

  /** 提交生成任务并入队（Worker 消费） */
  async createGeneration(dto: CreateGenerationTaskDto, operator?: { userId?: number; userName?: string }) {
    const task = this.genRepo.create({
      teamId: dto.teamId ?? null,
      type: dto.type || 'text',
      modelId: dto.modelId ?? null,
      modelKey: dto.modelKey ?? null,
      prompt: dto.prompt,
      params: dto.params ? JSON.stringify(dto.params) : null,
      status: 'pending',
      progress: 0,
      createdBy: operator?.userName,
    });
    const saved = await this.genRepo.save(task);
    try {
      saved.queueJobId = await this.queue.enqueue(QUEUE_GENERATION, { taskId: saved.id, attempt: 0 }, {
        jobId: `gen-${saved.id}-${Date.now()}`,
      });
      saved.status = 'queued' as any;
      await this.genRepo.save(saved);
    } catch (e: any) {
      // 入队失败必须落 failed：pending 不在清扫器覆盖范围内，会永久显示「排队中」
      saved.status = 'failed' as any;
      saved.errorMessage = `入队失败：${e?.message || e}`;
      await this.genRepo.save(saved).catch(() => undefined);
      this.emitGen(saved);
      throw new BadRequestException(`生成任务入队失败：${e?.message || e}`);
    }
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'generation.create',
      targetType: 'generation_task',
      targetId: saved.id,
      detail: { type: saved.type },
    });
    return this.toGenView(saved);
  }

  /**
   * 重试失败的生成任务。
   * 队列不再自动重投终态任务（避免重复调用付费模型 / 重跑渲染），
   * 所以必须提供显式重试入口，否则失败任务只能重建。
   */
  async retryGeneration(id: number, operator?: { userId?: number; userName?: string }, user?: RequestUser) {
    const task = await this.genRepo.findOne({ where: { id } });
    if (!task) throw new NotFoundException('生成任务不存在');
    await assertTeam(user, task.teamId, this.teams, '无权重试其他团队的生成任务');
    if (task.status === 'running') throw new BadRequestException('任务正在执行中，请等待结束后再重试');
    if (task.status === 'completed') throw new BadRequestException('任务已完成，无需重试');

    task.status = 'pending' as any;
    task.progress = 0;
    task.errorMessage = null;
    const saved = await this.genRepo.save(task);
    try {
      saved.queueJobId = await this.queue.enqueue(QUEUE_GENERATION, { taskId: saved.id, attempt: 0 }, {
        jobId: `gen-retry-${saved.id}-${Date.now()}`,
      });
      saved.status = 'queued' as any;
      await this.genRepo.save(saved);
    } catch (e: any) {
      saved.status = 'failed' as any;
      saved.errorMessage = `入队失败：${e?.message || e}`;
      await this.genRepo.save(saved).catch(() => undefined);
      throw new BadRequestException(`生成任务入队失败：${e?.message || e}`);
    }
    this.emitGen(saved);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'generation.retry',
      targetType: 'generation_task',
      targetId: saved.id,
      detail: { type: saved.type },
    });
    return this.toGenView(saved);
  }

  /**
   * 执行生成任务（由队列消费者调用）。
   * 文本：调模型 → 结果写入素材中心；视频：调已登记的视频模型 → 成片 mp4 入库（可播放）；
   * 数字人 / 混剪：ffmpeg 真实渲染。任何环节失败都落 failed 并带原因，不产出假产物。
   */
  async runGeneration(taskId: number, attempt = 0): Promise<void> {
    const task = await this.genRepo.findOne({ where: { id: taskId } });
    if (!task) return;
    // 终态任务不再执行：失败结果已经落库，队列重投若继续执行，
    // 每次都会重新调用付费模型 / 重跑 ffmpeg，且中途失败还会重复产出素材。
    if (task.status === 'completed' || task.status === 'failed' || task.status === 'cancelled') {
      if (attempt > 0) {
        this.logger.warn(`生成任务 #${taskId} 已是 ${task.status}，跳过队列第 ${attempt} 次重投`);
      }
      return;
    }

    task.status = 'running';
    task.progress = 10;
    await this.genRepo.save(task);
    this.emitGen(task);

    try {
      if (task.type === 'avatar' || task.type === 'mixcut') {
        await this.runRenderTask(task);
      } else if (task.type === 'video') {
        await this.runVideoTask(task);
      } else {
        const result = await this.ai.invoke(
          {
            modelId: task.modelId || undefined,
            modelKey: task.modelKey || undefined,
            prompt: task.prompt,
            params: task.params ? JSON.parse(task.params) : undefined,
          },
          { teamId: task.teamId ?? undefined, scene: 'content_generate', userName: task.createdBy },
        );
        task.progress = 80;
        await this.genRepo.save(task);
        this.emitGen(task);
        const asset = await this.assets.upload(
          {
            buffer: Buffer.from(result.content, 'utf8'),
            originalname: `text-${task.id}.txt`,
            mimetype: 'text/plain',
          },
          { source: 'ai', tags: ['AI 生成', 'text'], sourceTaskId: task.id, modelName: result.model, name: `AI 文本 #${task.id}` },
        );
        task.result = result.content;
        task.resultAssetId = asset.id;
      }

      task.progress = 100;
      task.status = 'completed';
      task.errorMessage = null;
      await this.genRepo.save(task);
      this.emitGen(task);
      await this.audit.record({
        action: 'generation.completed',
        targetType: 'generation_task',
        targetId: task.id,
        detail: { type: task.type, resultAssetId: task.resultAssetId },
      });
    } catch (err) {
      task.status = 'failed';
      task.errorMessage = (err as Error).message;
      await this.genRepo.save(task);
      this.emitGen(task);
      this.logger.warn(`生成任务 #${task.id} 失败：${task.errorMessage}`);
      // 不再向上抛：任务已落 failed，抛错只会让队列按退避重投，
      // 而重投进入时会被终态守卫拦下（重跑等于重复烧模型费用），没有实际收益。
    }
  }

  /**
   * 数字人 / 批量混剪：真实 ffmpeg 渲染（不再只推进度条）。
   *
   * params 约定：
   *  - avatar：{ imageAssetId, audioAssetId?, text?, width?, height?, zoom? }
   *  - mixcut：{ clipAssetIds: number[], segmentSec?, transition?('none'|'fade'), bgmAssetId?, width?, height? }
   * 渲染失败（未装 ffmpeg / TTS 未配置 / 素材缺失）直接抛错，任务落 failed 并带原因，
   * 不产出占位文件。
   */
  private async runRenderTask(task: GenerationTask): Promise<void> {
    let params: any = {};
    try {
      params = task.params ? JSON.parse(task.params) : {};
    } catch {
      throw new BadRequestException('生成参数不是合法 JSON');
    }

    task.progress = 30;
    await this.genRepo.save(task);
    this.emitGen(task);

    const result =
      task.type === 'avatar'
        ? await this.render.avatar({
            imageAssetId: Number(params.imageAssetId ?? params.assetIds?.[0]),
            audioAssetId: params.audioAssetId ? Number(params.audioAssetId) : undefined,
            text: params.text ?? task.prompt ?? undefined,
            width: params.width ? Number(params.width) : undefined,
            height: params.height ? Number(params.height) : undefined,
            zoom: params.zoom !== false,
          })
        : await this.render.mixCut({
            clipAssetIds: (params.clipAssetIds || params.assetIds || []).map(Number),
            segmentSec: params.segmentSec ? Number(params.segmentSec) : undefined,
            maxSegmentSec: params.maxSegmentSec ? Number(params.maxSegmentSec) : undefined,
            transition: params.transition === 'fade' ? 'fade' : 'none',
            bgmAssetId: params.bgmAssetId ? Number(params.bgmAssetId) : undefined,
            width: params.width ? Number(params.width) : undefined,
            height: params.height ? Number(params.height) : undefined,
            maxDurationSec: params.maxDurationSec ? Number(params.maxDurationSec) : undefined,
          });

    if (!result.supported || !result.buffer) {
      throw new BadRequestException(result.reason || '渲染引擎不可用');
    }

    task.progress = 80;
    await this.genRepo.save(task);
    this.emitGen(task);

    const asset = await this.assets.upload(
      {
        buffer: result.buffer,
        originalname: `${task.type}-${task.id}.mp4`,
        mimetype: result.mimeType || 'video/mp4',
      },
      {
        teamId: task.teamId ?? undefined,
        source: 'ai',
        tags: ['AI 生成', task.type === 'avatar' ? '数字人' : '混剪'],
        sourceTaskId: task.id,
        modelName: task.modelKey || undefined,
        name: `${task.type === 'avatar' ? '数字人成片' : '混剪成片'} #${task.id}`,
      },
    );

    task.result = JSON.stringify({
      plan: result.plan || {},
      durationSec: result.durationSec ?? null,
      assetId: asset.id,
      engine: 'ffmpeg',
    });
    task.resultAssetId = asset.id;
  }

  /**
   * 文生视频 / 图生视频：调用已登记的视频模型（OpenAI Sora 兼容 /videos/generations），
   * 成片二进制直接入库为 video/mp4 素材，任务页与素材中心都能直接播放。
   *
   * 与旧的「占位 JSON」不同：未登记 capability=video 的模型、模型未返回可下载内容，
   * 一律抛错让任务落 failed 并带上原因，不再产出播不了的假产物。
   *
   * params 约定：{ imageUrl?, duration?, size?, modelId?, modelKey?, params? }
   */
  private async runVideoTask(task: GenerationTask): Promise<void> {
    let params: any = {};
    try {
      params = task.params ? JSON.parse(task.params) : {};
    } catch {
      throw new BadRequestException('生成参数不是合法 JSON');
    }

    task.progress = 30;
    await this.genRepo.save(task);
    this.emitGen(task);

    const video = await this.ai.generateVideoBinary(
      {
        modelId: task.modelId || (params.modelId ? Number(params.modelId) : undefined),
        modelKey: task.modelKey || params.modelKey || undefined,
        prompt: task.prompt,
        imageUrl: params.imageUrl,
        duration: params.duration ? Number(params.duration) : undefined,
        size: params.size,
        params: params.params,
      },
      { teamId: task.teamId ?? undefined, userName: task.createdBy },
    );

    task.progress = 80;
    await this.genRepo.save(task);
    this.emitGen(task);

    const asset = await this.assets.upload(
      {
        buffer: video.buffer,
        originalname: `video-${task.id}.mp4`,
        mimetype: video.mimeType || 'video/mp4',
      },
      {
        teamId: task.teamId ?? undefined,
        source: 'ai',
        tags: ['AI 生成', 'video'],
        sourceTaskId: task.id,
        modelName: video.model,
        name: `AI 视频 #${task.id}`,
      },
    );

    task.result = JSON.stringify({
      assetId: asset.id,
      model: video.model,
      coverUrl: video.coverUrl ?? null,
      sourceUrl: video.sourceUrl ?? null,
    });
    task.resultAssetId = asset.id;
  }

  /** 渲染能力探针（ffmpeg / TTS 是否可用） */
  renderCapabilities() {
    return this.render.capabilities();
  }

  /** 直接发起一次混剪（不入队，接口同步返回成片素材），用于即时预览 */
  async renderMixCutNow(
    body: {
      clipAssetIds?: number[];
      segmentSec?: number;
      transition?: string;
      bgmAssetId?: number;
      width?: number;
      height?: number;
      maxDurationSec?: number;
      teamId?: number;
    },
    user?: RequestUser,
  ) {
    const ids = (body?.clipAssetIds || []).map(Number).filter((n) => Number.isFinite(n));
    if (!ids.length) throw new BadRequestException('请至少选择一个视频素材');
    // 每个片段都做归属校验，避免用别人的素材渲染
    for (const id of ids) await this.assets.detail(id, user);
    if (body.bgmAssetId) await this.assets.detail(Number(body.bgmAssetId), user);

    const result = await this.render.mixCut({
      clipAssetIds: ids,
      segmentSec: body.segmentSec ? Number(body.segmentSec) : undefined,
      transition: body.transition === 'fade' ? 'fade' : 'none',
      bgmAssetId: body.bgmAssetId ? Number(body.bgmAssetId) : undefined,
      width: body.width ? Number(body.width) : undefined,
      height: body.height ? Number(body.height) : undefined,
      maxDurationSec: body.maxDurationSec ? Number(body.maxDurationSec) : undefined,
    });
    if (!result.supported || !result.buffer) return result;

    const teamId = body.teamId ?? user?.teamId ?? undefined;
    await assertTeam(user, teamId, this.teams, '无权把成片写入其他团队');
    const asset = await this.assets.upload(
      { buffer: result.buffer, originalname: `mixcut-${Date.now()}.mp4`, mimetype: 'video/mp4' },
      { teamId, source: 'ai', tags: ['混剪'], name: `混剪成片 ${new Date().toISOString().slice(0, 19)}` },
    );
    return { ...result, assetId: asset.id, storageKey: asset.storageKey };
  }

  private emitGen(task: GenerationTask): void {
    // 复用任务事件通道，前端任务中心同样能看到生成进度
    const kind = task.type === 'text' ? 'text' : 'video';
    const label =
      task.type === 'avatar' ? '数字人' : task.type === 'mixcut' ? '混剪' : task.type === 'video' ? '视频' : '文本';
    this.events.taskUpdate({
      taskId: task.id,
      teamId: task.teamId,
      platform: kind,
      title: `AI ${label}生成 #${task.id}`,
      status: task.status === 'completed' ? 'completed' : task.status === 'failed' ? 'failed' : 'active',
      errorMessage: task.errorMessage,
      at: new Date().toISOString(),
    });
  }

  /* ==================== 工具 ==================== */

  /**
   * 计算人工修改率（0~100）：以「编辑距离 / 原稿长度」衡量差异幅度。
   * 只比较前 4000 字，避免长文 O(n²) 开销。
   */
  editRatioOf(aiRaw: string, human: string): number {
    const a = (aiRaw || '').slice(0, 4000);
    const b = (human || '').slice(0, 4000);
    if (!a) return b ? 100 : 0;
    const dist = this.levenshtein(a, b);
    return Math.min(100, Math.round((dist / a.length) * 100));
  }

  private levenshtein(a: string, b: string): number {
    const la = a.length;
    const lb = b.length;
    if (la === 0) return lb;
    if (lb === 0) return la;
    let prev = new Array<number>(lb + 1);
    let cur = new Array<number>(lb + 1);
    for (let j = 0; j <= lb; j += 1) prev[j] = j;
    for (let i = 1; i <= la; i += 1) {
      cur[0] = i;
      for (let j = 1; j <= lb; j += 1) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      }
      const tmp = prev;
      prev = cur;
      cur = tmp;
    }
    return prev[lb];
  }

  private firstLine(text: string): string {
    return (text || '').split('\n').map((s) => s.trim()).find(Boolean)?.slice(0, 60) || '';
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * 文本内容「AI 配图」：按标题 / 主题 / 标签组合提示词生成封面图，
   * 下载后写入素材中心并挂到当前内容的 assetIds（同时落版本快照）。
   * 已通过审核 / 回收站内容不允许再改，避免绕过审核或复活脏数据。
   */
  async generateCover(
    id: number,
    dto: {
      modelId?: number;
      modelKey?: string;
      prompt?: string;
      size?: string;
      style?: string;
      negativePrompt?: string;
      seed?: number;
    },
    operator?: { userId?: number; userName?: string },
    user?: RequestUser,
  ) {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('内容不存在');
    await assertTeam(user, row.teamId, this.teams, '无权为该内容生成配图');
    if (row.reviewStatus === 'approved') throw new BadRequestException('已通过审核的内容不可再修改');
    if (row.reviewStatus === 'deleted') throw new BadRequestException('内容已在回收站，请先恢复');

    const parsedTags = this.parseTags(row.tags);
    const prompt =
      String(dto.prompt || '').trim() ||
      [
        `为以下内容生成一张高质量封面图：${row.title}`,
        row.topic ? `主题：${row.topic}` : '',
        parsedTags.length ? `关键词：${parsedTags.join('、')}` : '',
        '要求：构图干净、主体突出、适合社媒封面，含留白但不含文字。',
      ]
        .filter(Boolean)
        .join('\n');

    const result = await this.ai.generateImage(
      {
        modelId: dto.modelId,
        modelKey: dto.modelKey,
        prompt,
        size: (dto.size as any) || '1024x1024',
        n: 1,
        style: dto.style,
        negativePrompt: dto.negativePrompt,
        seed: dto.seed,
        responseFormat: 'url',
      },
      { teamId: row.teamId ?? undefined, userId: operator?.userId, userName: operator?.userName },
    );

    const img = result.images?.[0];
    if (!img) throw new BadRequestException('图像模型未返回图片');
    let buffer: Buffer;
    let mime = 'image/png';
    if (img.b64Json) {
      buffer = Buffer.from(img.b64Json, 'base64');
    } else if (img.url) {
      const res: any = await (globalThis as any).fetch(img.url);
      if (!res?.ok) throw new BadRequestException('下载生成的图片失败');
      buffer = Buffer.from(await res.arrayBuffer());
      const ct = res.headers?.get?.('content-type');
      if (ct) mime = String(ct).split(';')[0];
    } else {
      throw new BadRequestException('图像结果缺少图片地址');
    }

    const asset: any = await this.assets.upload(
      { buffer, originalname: `ai-cover-${Date.now()}.png`, mimetype: mime, size: buffer.length },
      {
        teamId: row.teamId ?? undefined,
        source: 'ai',
        name: `AI配图-${row.title}`.slice(0, 64),
        modelName: result.model,
        createdBy: operator?.userName,
      },
      operator,
    );

    let assetIds: number[] = [];
    try {
      assetIds = row.assetIds ? JSON.parse(row.assetIds) : [];
    } catch {
      assetIds = [];
    }
    if (!assetIds.includes(Number(asset.id))) assetIds.unshift(Number(asset.id));
    row.assetIds = JSON.stringify(assetIds);
    if (!row.mediaType || row.mediaType === 'text') row.mediaType = 'graphic';
    const saved = await this.repo.save(row);
    await this.snapshot(saved, 'edit', operator, 'AI 配图');

    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'content.ai_cover',
      targetType: 'content',
      targetId: id,
      detail: { assetId: asset.id, model: result.model },
    });

    return { assetId: asset.id, url: img.url || null, model: result.model, prompt };
  }

  /** 业务校验：非纯文本内容必须有素材，避免「选了视频形态却没有媒体」的脏数据 */
  private assertMediaConsistency(mediaType: string, assetIds?: number[]): void {
    if (!mediaType || mediaType === 'text') return;
    if (!assetIds || !assetIds.length) {
      throw new BadRequestException('图片 / 视频 / 图文内容需至少挂载一个素材，请先在素材中心选择');
    }
  }

  private toView(r: Content) {
    let variants: any = {};
    try {
      variants = r.platformVariants ? JSON.parse(r.platformVariants) : {};
    } catch {
      variants = {};
    }
    return {
      id: r.id,
      teamId: r.teamId,
      title: r.title,
      body: r.body,
      aiRawVersion: r.aiRawVersion,
      promptTemplateId: r.promptTemplateId,
      aiModel: r.aiModel,
      humanEdited: r.humanEdited,
      editRatio: r.editRatio,
      platformVariants: variants,
      mediaType: r.mediaType,
      assetIds: (() => {
        try {
          return r.assetIds ? JSON.parse(r.assetIds) : [];
        } catch {
          return [];
        }
      })(),
      reviewStatus: r.reviewStatus,
      reviewNote: r.reviewNote,
      reviewerId: r.reviewerId,
      approvalStep: r.approvalStep,
      approvalLevels: r.approvalLevels,
      approvalChain: this.parseTagsChain(r.approvalChain),
      topic: r.topic,
      tags: this.parseTags(r.tags),
      scheduledPublishAt: r.scheduledPublishAt,
      createdBy: r.createdBy,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };
  }

  /** 标签规范化：去空白 + 小写 + 去重，空则返回 null（不存储空数组） */
  private normalizeTags(tags?: string[]): string | null {
    const clean = (tags || [])
      .map((t) => String(t || '').trim().toLowerCase())
      .filter(Boolean);
    return clean.length ? JSON.stringify(Array.from(new Set(clean))) : null;
  }

  /** 安全解析标签 JSON 数组 */
  private parseTags(raw?: string): string[] {
    if (!raw) return [];
    try {
      const v = JSON.parse(raw);
      return Array.isArray(v) ? v.map(String) : [];
    } catch {
      return [];
    }
  }

  /** 安全解析审批链 */
  private parseTagsChain(raw?: string): any[] {
    if (!raw) return [];
    try {
      const v = JSON.parse(raw);
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  }

  /** 标签云：聚合团队内容的热门标签（Top N），供统一标签体系展示 */
  async tagsCloud(teamId?: number, limit = 30): Promise<{ tag: string; count: number }[]> {
    const qb = this.repo.createQueryBuilder('c').where("c.tags IS NOT NULL AND c.tags != '[]'");
    if (teamId) {
      const tids = await this.teams.scopeIds(Number(teamId));
      qb.andWhere('c.teamId IN (:...tids)', { tids });
    }
    const rows = await qb.getMany();
    const freq = new Map<string, number>();
    for (const r of rows) {
      for (const t of this.parseTags(r.tags)) freq.set(t, (freq.get(t) || 0) + 1);
    }
    return [...freq.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, limit);
  }

  private toGenView(r: GenerationTask) {
    return {
      id: r.id,
      teamId: r.teamId,
      type: r.type,
      modelId: r.modelId,
      modelKey: r.modelKey,
      prompt: r.prompt,
      status: r.status,
      progress: r.progress,
      result: r.result,
      resultAssetId: r.resultAssetId,
      contentId: r.contentId,
      errorMessage: r.errorMessage,
      queueJobId: r.queueJobId,
      createdBy: r.createdBy,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };
  }
}
