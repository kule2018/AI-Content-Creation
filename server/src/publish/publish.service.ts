import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, DataSource, In, Repository } from 'typeorm';
import { PublishTask } from './entities/publish-task.entity';
import {
  BatchRetryDto,
  CreatePublishTaskDto,
  PublishFromContentDto,
  UpdatePublishTaskDto,
} from './dto/publish.dto';
import { ContentService } from '../content/content.service';
import { appendVariantTags, pickPlatformVariant } from '../content/platform-variant.rules';
import { PublisherRegistry } from './publishers/publisher.registry';
import { AccountsService } from '../accounts/accounts.service';
import { AssetsService } from '../assets/assets.service';
import { CryptoService } from '../common/crypto.service';
import { AuditService } from '../common/audit/audit.service';
import { PageQueryDto, toPageResult, toSkipTake } from '../common/pagination';
import { QUEUE_PUBLISH, TASK_QUEUE, type TaskQueue } from '../scheduler/task-queue';
import { RateLimiterService } from '../scheduler/rate-limiter.service';
import { EventsService } from '../gateway/events.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SensitiveWordService } from '../compliance/sensitive-word.service';
import { MediaModerationService } from '../compliance/media-moderation.service';
import { TeamsService } from '../auth/teams.service';
import { EngagementService } from '../engagement/engagement.service';
import { assertTeam, tenantScope } from '../auth/tenant';
import type { RequestUser } from '../auth/jwt.strategy';
import type { PublishJobData } from '../scheduler/task-queue';

/** 默认随机化窗口（分钟）：仅作用于排期任务 */
const DEFAULT_JITTER = 5;

/** active 状态超过该时长（毫秒）视为中断，允许重新执行（与定时清扫阈值保持一致） */
const STALE_ACTIVE_MS = 15 * 60_000;

/**
 * 发布任务编排。
 * 职责边界：
 *  - 本服务负责任务状态机、排队与退避策略；
 *  - 平台差异全部封装在 PlatformPublisher 里，新增平台不改这里；
 *  - 限流不判失败，只让任务重新排队（避免批量失败）。
 */
@Injectable()
export class PublishService {
  private readonly logger = new Logger(PublishService.name);

  constructor(
    @InjectRepository(PublishTask) private readonly repo: Repository<PublishTask>,
    @Inject(TASK_QUEUE) private readonly queue: TaskQueue,
    private readonly registry: PublisherRegistry,
    private readonly accounts: AccountsService,
    private readonly assets: AssetsService,
    private readonly crypto: CryptoService,
    private readonly limiter: RateLimiterService,
    private readonly audit: AuditService,
    private readonly events: EventsService,
    private readonly notifications: NotificationsService,
    private readonly words: SensitiveWordService,
    private readonly media: MediaModerationService,
    private readonly contents: ContentService,
    private readonly teams: TeamsService,
    private readonly engagement: EngagementService,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * 发布前合规卡口：命中禁止级敏感词直接拒绝建任务。
   * 与「合规检测」页共用同一份词库；按平台规则不提供任何绕过开关。
   */
  private async assertCompliant(title: string, body: string, teamId?: number): Promise<void> {
    const scan = await this.words.scan(`${title}\n${body || ''}`, { teamId });
    if (scan.action !== 'block') return;
    const words = scan.hits.filter((h) => h.action === 'block').map((h) => h.word);
    throw new BadRequestException(`内容命中合规禁用词：${words.join('、') || '未知'}，请修改后再发布`);
  }

  /**
   * 媒体合规卡口：图片鉴黄 / 视频抽帧 + OCR + ASR 判定为 block 的素材不允许发布。
   * 审核引擎不可用时不会拦（status=unsupported），但会写日志提示补配置，避免「什么都不查却假装通过」。
   */
  private async assertMediaCompliant(assetKeys: string[]): Promise<void> {
    if (!assetKeys?.length) return;
    const guard = await this.media.guardAssets(assetKeys.map(Number).filter((n) => Number.isFinite(n)));
    if (guard.blocked.length) {
      const detail = guard.blocked.map((b) => `素材 #${b.assetId}${b.labels.length ? `（${b.labels.join('、')}）` : ''}`).join('；');
      throw new BadRequestException(`媒体审核未通过，禁止发布：${detail}`);
    }
    if (guard.unsupported.length) {
      this.logger.warn(
        `媒体审核能力不足：素材 ${guard.unsupported.map((id) => `#${id}`).join('、')} 未完成审核，` +
          `可配置 MEDIA_NSFW_URL / OCR_BIN / ASR_API_URL 后重试`,
      );
    }
  }

  /**
   * 推送任务状态事件。
   * 业务侧只调用这一个出口，WebSocket 房间与推送细节由 EventsService / 网关负责。
   */
  private emit(task: PublishTask): void {
    this.events.taskUpdate({
      taskId: task.id,
      teamId: task.teamId,
      accountId: task.accountId,
      platform: task.platform,
      title: task.title,
      status: task.status,
      errorCode: task.errorCode,
      errorMessage: task.errorMessage,
      scheduledAt: task.scheduledAt,
      platformPostId: task.platformPostId,
      at: new Date().toISOString(),
    });
  }

  /* ==================== 列表 / 详情 / 统计 ==================== */

  async list(query: PageQueryDto & { status?: string; platform?: string; accountId?: number; teamId?: number }) {
    const qb = this.repo.createQueryBuilder('t');
    if (query.keyword) {
      qb.andWhere(
        new Brackets((w) => {
          w.where('t.title LIKE :kw', { kw: `%${query.keyword}%` }).orWhere('t.body LIKE :kw', {
            kw: `%${query.keyword}%`,
          });
        }),
      );
    }
    if (query.status) qb.andWhere('t.status = :st', { st: query.status });
    if (query.platform) qb.andWhere('t.platform = :pf', { pf: query.platform });
    if (query.accountId) qb.andWhere('t.accountId = :aid', { aid: query.accountId });
    // 多租户：父团队可见自身与全部子孙团队的数据
    if (query.teamId) {
      const tids = await this.teams.scopeIds(Number(query.teamId));
      qb.andWhere('t.teamId IN (:...tids)', { tids });
    }
    const { skip, take } = toSkipTake(query);
    const [rows, total] = await qb.orderBy('t.scheduledAt', 'DESC').skip(skip).take(take).getManyAndCount();
    return toPageResult(rows.map((r) => this.toView(r)), total, query);
  }

  async detail(id: number, user?: RequestUser) {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('任务不存在');
    // IDOR 防护：不能靠猜 ID 跨团队读取任务
    await assertTeam(user, row.teamId, this.teams, '无权查看其他团队的发布任务');
    return this.toView(row);
  }

  /** 各平台限流窗口用量（当前分钟） */
  async rateLimits() {
    const platforms = this.registry.list();
    const out: any[] = [];
    for (const p of platforms) {
      const usage = await this.limiter.usage(p);
      out.push({ platform: p, ...usage });
    }
    return out;
  }

  /** 统计：状态分布 + 队列积压 + 已接入平台（按租户收敛，避免跨团队看到别家任务量） */
  async stats(user?: RequestUser, teamIdOverride?: number) {
    const teamId = teamIdOverride ?? tenantScope(user);
    // 直接在库里按状态聚合：任务量大时避免把全表实体读进内存。
    const qb = this.repo
      .createQueryBuilder('t')
      .select('t.status', 'status')
      .addSelect('COUNT(*)', 'cnt')
      .groupBy('t.status');
    if (teamId) {
      const tids = await this.teams.scopeIds(teamId);
      qb.andWhere('t.teamId IN (:...tids)', { tids });
    }
    const raw = await qb.getRawMany();
    const byStatus: Record<string, number> = {};
    let total = 0;
    for (const r of raw) {
      const cnt = Number(r.cnt) || 0;
      byStatus[r.status] = cnt;
      total += cnt;
    }
    const done = byStatus.completed || 0;
    return {
      total,
      byStatus,
      successRate: total ? Math.round((done / total) * 100) : null,
      queue: await this.queue.stats(),
      platforms: this.registry.list(),
    };
  }

  /* ==================== 创建 / 排期 ==================== */

  async create(
    dto: CreatePublishTaskDto,
    operator?: { userId?: number; userName?: string },
    user?: RequestUser,
  ) {
    // 账号归属校验：非管理员不能拿别家团队账号发布
    const account: any = await this.accounts.detail(dto.accountId, user);
    if (!account) throw new NotFoundException('账号不存在');
    if (!this.registry.get(account.platform)) {
      throw new BadRequestException(`平台 ${account.platform} 尚未接入发布器，已接入：${this.registry.list().join('、')}`);
    }
    if (account.status !== 'active') throw new BadRequestException('账号未启用或登录态已过期');
    // 合规前置：命中禁止级敏感词不建任务，避免污染队列
    await this.assertCompliant(dto.title, dto.body, account.teamId);

    // 若指定了内容但未显式传素材，从内容挂载的 assetIds 兜底（保证图文/视频不退化）
    let assetKeys = dto.assetKeys;
    if ((!assetKeys || !assetKeys.length) && dto.contentId) {
      try {
        const content: any = await this.contents.detail(dto.contentId, user);
        const ids = Array.isArray(content?.assetIds) ? content.assetIds : [];
        if (ids.length) assetKeys = ids.map((id: any) => String(id));
      } catch {
        /* 内容读取失败不阻塞：按纯文本发布 */
      }
    }

    // 目标团队必须在当前用户可管理范围内（非管理员即使在 body 里塞 teamId 也无效）
    const teamId = dto.teamId ?? account.teamId ?? null;
    await assertTeam(user, teamId, this.teams, '无权把发布任务创建到其他团队');

    // 媒体合规：挂载的图片/视频先过鉴黄 + 抽帧 + OCR/ASR，block 级直接拒绝入队
    await this.assertMediaCompliant((assetKeys || []).map((k: any) => String(k)));

    const planned = dto.scheduledAt ? new Date(dto.scheduledAt) : new Date();
    if (Number.isNaN(planned.getTime())) throw new BadRequestException('发布时间格式不正确');
    // 抖动只作用于「已排期」的任务，用来打散批量定时；
    // 用户点「立即发布」必须真的立刻发，不能随机往后推几分钟。
    const scheduledAt = dto.scheduledAt ? this.applyJitter(planned, dto.jitterMinutes ?? DEFAULT_JITTER) : planned;

    // 事务 + 账号行锁：把「查重 → 插入」串行化，避免双击 / 并发批量各建一条任务导致重复发帖
    const saved = await this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT id FROM `accounts` WHERE id = ? FOR UPDATE', [account.id]);
      if (dto.contentId) {
        const busy = await manager.getRepository(PublishTask).findOne({
          where: {
            contentId: dto.contentId,
            accountId: dto.accountId,
            status: In(['draft', 'scheduled', 'queued', 'active']),
          },
          order: { id: 'DESC' },
        });
        if (busy) {
          throw new BadRequestException(`该内容在该账号已有进行中的任务 #${busy.id}，请勿重复发布`);
        }
      }
      const repo = manager.getRepository(PublishTask);
      const task = repo.create({
        teamId,
        contentId: dto.contentId ?? null,
        accountId: dto.accountId,
        platform: account.platform,
        variantPlatform: dto.variantPlatform ?? null,
        title: dto.title,
        body: dto.body,
        assetKeys: assetKeys?.length ? JSON.stringify(assetKeys) : null,
        scheduledAt,
        status: 'scheduled',
        maxRetry: dto.maxRetry ?? 5,
        createdBy: operator?.userName,
      });
      return repo.save(task);
    });
    await this.enqueue(saved);

    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      accountId: saved.accountId,
      action: 'publish.create',
      targetType: 'publish_task',
      targetId: saved.id,
      detail: { platform: saved.platform, scheduledAt },
    });
    return this.toView(saved);
  }

  /**
   * 从内容库一键发布：一条内容 × 多个账号 → 多条发布任务。
   *
   * 设计要点：
   *  - 只允许已审核通过的内容（与「AI 辅助而非替代」的修改率卡口衔接）；
   *  - 逐个账号创建，单个账号失败（未启用 / 未接发布器 / 重复排期）只跳过并返回原因，不整体失败；
   *  - 合规校验复用 create() 内的卡口，命中禁止级敏感词的任务不会入队。
   */
  async createFromContent(
    dto: PublishFromContentDto,
    operator?: { userId?: number; userName?: string },
    user?: RequestUser,
  ) {
    // 内容归属校验：不能靠猜 contentId 把别家团队的内容分发出去
    const content: any = await this.contents.detail(dto.contentId, user);
    if (content.reviewStatus !== 'approved') {
      throw new BadRequestException('仅审核通过的内容可以发布，请先在「审核队列」通过审核');
    }

    // 目标团队先卡口，避免「内容校验通过、账号逐个失败」这种半截结果
    const targetTeamId = dto.teamId ?? content.teamId ?? undefined;
    await assertTeam(user, targetTeamId, this.teams, '无权把内容发布到其他团队');

    const accountIds = [...new Set((dto.accountIds || []).map(Number))].filter((n) => Number.isFinite(n));
    if (!accountIds.length) throw new BadRequestException('请至少选择一个发布账号');

    const created: any[] = [];
    const skipped: { accountId: number; reason: string }[] = [];
    const variantSelections: {
      accountId: number;
      platform: string;
      used: 'variant' | 'original';
      reason?: string;
    }[] = [];

    for (const accountId of accountIds) {
      try {
        // 幂等：同一内容 + 同一账号已有进行中的任务时跳过，避免重复分发
        const busy = await this.repo.findOne({
          where: { contentId: content.id, accountId, status: In(['draft', 'scheduled', 'queued', 'active']) },
          order: { id: 'DESC' },
        });
        if (busy) {
          skipped.push({ accountId, reason: `该账号已有进行中的任务 #${busy.id}` });
          continue;
        }

        // 按账号所属平台挑选差异化版本；没有版本的平台回退原稿，并逐账号说明原因。
        // 替换后的 title / body 仍会经过 create() 里的敏感词与媒体合规卡口。
        let title: string = content.title;
        let body: string = content.body;
        let variantPlatform: string | undefined;
        if (dto.usePlatformVariants) {
          try {
            const account: any = await this.accounts.detail(accountId, user);
            const platform = String(account?.platform || '');
            const variant = pickPlatformVariant(content.platformVariants, platform);
            if (variant) {
              title = variant.title;
              body = appendVariantTags(variant.body, variant.tags, platform);
              // 落归因标记：复盘时才知道这条任务用的是平台版本而非原稿
              variantPlatform = platform;
              variantSelections.push({ accountId, platform, used: 'variant' });
            } else {
              variantSelections.push({
                accountId,
                platform,
                used: 'original',
                reason: '该平台尚无可用版本，已回退原稿',
              });
            }
          } catch (err: any) {
            variantSelections.push({
              accountId,
              platform: '',
              used: 'original',
              reason: `读取账号平台失败（${err?.message || '未知原因'}），已回退原稿`,
            });
          }
        }

        const task = await this.create(
          {
            contentId: content.id,
            accountId,
            title,
            body,
            variantPlatform,
            // 关键：内容挂载的媒体要带进发布任务，否则图片/视频内容会退化成纯文本发布
            assetKeys: (content.assetIds || []).map((id: any) => String(id)),
            scheduledAt: dto.scheduledAt,
            jitterMinutes: dto.jitterMinutes,
            maxRetry: dto.maxRetry,
            teamId: targetTeamId,
          },
          operator,
          user,
        );
        created.push(task);
      } catch (err: any) {
        skipped.push({ accountId, reason: err?.message || '创建任务失败' });
      }
    }

    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'publish.from_content',
      targetType: 'content',
      targetId: content.id,
      detail: {
        accountIds,
        created: created.length,
        skipped: skipped.length,
        usePlatformVariants: !!dto.usePlatformVariants,
        variantUsed: variantSelections.filter((v) => v.used === 'variant').length,
      },
    });
    this.logger.log(`内容 #${content.id} 分发：成功 ${created.length}，跳过 ${skipped.length}`);
    return { contentId: content.id, title: content.title, created, skipped, variantSelections };
  }

  /**
   * 发布时间随机化：在计划时刻 ±窗口 内取随机点。
   * 目的是降低「整点批量发布」这类机械特征（合规策略），不改变用户预期窗口。
   */
  private applyJitter(planned: Date, jitterMinutes: number): Date {
    const minutes = Math.max(0, Math.min(60, jitterMinutes));
    if (!minutes) return planned;
    const offset = Math.floor(Math.random() * (minutes * 2 + 1)) - minutes;
    return new Date(planned.getTime() + offset * 60_000);
  }

  /** 入队：按 scheduledAt 计算延迟；已过期则立即执行 */
  private async enqueue(task: PublishTask): Promise<void> {
    // 改期 / 重试时必须先撤掉旧 job：否则旧延迟任务仍会在原定时间触发，
    // 任务状态是 queued 就会被它提前执行，用户的改期等于没生效。
    if (task.queueJobId) {
      try {
        await this.queue.remove(task.queueJobId);
      } catch (e: any) {
        // 旧 job 撤不掉时继续入队会出现「同一任务两个 job」：旧 job 按老时间执行，
        // 用户看到的改期 / 取消等于失效。至少必须留痕，便于排查提前发布。
        this.logger.warn(`任务 #${task.id} 旧队列 job 移除失败：${e?.message || e}`);
      }
    }
    const delayMs = Math.max(0, task.scheduledAt.getTime() - Date.now());
    try {
      const jobId = await this.queue.enqueue(QUEUE_PUBLISH, { taskId: task.id, attempt: task.retryCount }, {
        delayMs,
        jobId: `publish-${task.id}-${task.retryCount}-${Date.now()}`,
      });
      task.queueJobId = jobId;
      task.status = 'queued';
      await this.repo.save(task);
      this.emit(task);
    } catch (e: any) {
      // 入队失败必须落状态：留在 scheduled 的话清扫器不认这个状态，
      // 任务会永远显示「已排期」但没有任何东西推进它。
      task.status = 'failed';
      task.errorCode = 'ENQUEUE_FAILED';
      task.errorMessage = `入队失败：${e?.message || e}（可点「重试」重新入队）`;
      await this.repo.save(task).catch(() => undefined);
      this.emit(task);
      throw new BadRequestException(`任务入队失败：${e?.message || e}`);
    }
  }

  async update(
    id: number,
    dto: UpdatePublishTaskDto,
    operator?: { userId?: number; userName?: string },
    user?: RequestUser,
  ) {
    const task = await this.repo.findOne({ where: { id } });
    if (!task) throw new NotFoundException('任务不存在');
    await assertTeam(user, task.teamId, this.teams, '无权修改其他团队的发布任务');
    if (!['draft', 'scheduled', 'failed', 'manual'].includes(task.status)) {
      throw new BadRequestException('仅草稿 / 已排期 / 失败 / 人工介入状态可修改');
    }
    if (dto.title !== undefined) task.title = dto.title;
    if (dto.body !== undefined) task.body = dto.body;
    // 改稿同样过合规卡口：避免「先建干净稿件，再改成违规内容」
    if (dto.title !== undefined || dto.body !== undefined) {
      await this.assertCompliant(task.title, task.body, task.teamId);
    }
    if (dto.assetKeys !== undefined) task.assetKeys = dto.assetKeys?.length ? JSON.stringify(dto.assetKeys) : null;
    if (dto.scheduledAt) task.scheduledAt = new Date(dto.scheduledAt);
    if (dto.status) task.status = dto.status;

    const saved = await this.repo.save(task);
    // 重新排期：先撤掉旧 job 再入队
    if (dto.scheduledAt || dto.status === 'scheduled') {
      if (saved.queueJobId) await this.queue.remove(saved.queueJobId).catch(() => undefined);
      await this.enqueue(saved);
    }
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'publish.update',
      targetType: 'publish_task',
      targetId: id,
      detail: { title: dto.title, scheduledAt: dto.scheduledAt },
    });
    return this.toView(saved);
  }

  /** 取消：移除队列任务并标记 cancelled */
  async cancel(id: number, operator?: { userId?: number; userName?: string }, user?: RequestUser) {
    const task = await this.repo.findOne({ where: { id } });
    if (!task) throw new NotFoundException('任务不存在');
    await assertTeam(user, task.teamId, this.teams, '无权取消其他团队的发布任务');
    if (task.queueJobId) await this.queue.remove(task.queueJobId).catch(() => undefined);
    task.status = 'cancelled';
    await this.repo.save(task);
    this.emit(task);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'publish.cancel',
      targetType: 'publish_task',
      targetId: id,
    });
    return this.toView(task);
  }

  /** 重试：重置为排队，重新入队（保留 retryCount 供退避判断） */
  async retry(id: number, operator?: { userId?: number; userName?: string }, user?: RequestUser) {
    const task = await this.repo.findOne({ where: { id } });
    if (!task) throw new NotFoundException('任务不存在');
    await assertTeam(user, task.teamId, this.teams, '无权重试其他团队的发布任务');
    if (!['failed', 'manual'].includes(task.status)) throw new BadRequestException('仅失败 / 人工介入任务可重试');
    task.status = 'queued';
    task.errorCode = null;
    task.errorMessage = null;
    await this.repo.save(task);
    await this.enqueue(task);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'publish.retry',
      targetType: 'publish_task',
      targetId: id,
      detail: { retryCount: task.retryCount },
    });
    return this.toView(task);
  }

  async batchRetry(
    dto: BatchRetryDto,
    operator?: { userId?: number; userName?: string },
    user?: RequestUser,
  ) {
    const results: { id: number; ok: boolean; message?: string }[] = [];
    for (const id of dto.ids) {
      try {
        await this.retry(id, operator, user);
        results.push({ id, ok: true });
      } catch (err) {
        results.push({ id, ok: false, message: (err as Error).message });
      }
    }
    return results;
  }

  /* ==================== 执行（由队列消费者调用） ==================== */

  /**
   * 执行发布：限流 → 凭证 → 平台发布器 → 回写状态。
   * @throws 需要队列重试时抛错（BullMQ / 内存队列会按退避策略重投）
   */
  async execute(taskId: number, attempt = 0): Promise<void> {
    const task = await this.repo.findOne({ where: { id: taskId } });
    if (!task) return;
    // manual = 已转人工，旧 job 即使残留也不能再自动执行
    if (['completed', 'cancelled', 'manual'].includes(task.status)) return;
    if (task.status === 'active') {
      // 并发保护：正常执行中的任务不重复跑；但停在 active 太久说明进程被中断，
      // 这里放行重入（配合定时任务清扫，避免任务永远卡在「发布中」）
      const staleMs = Date.now() - new Date(task.updatedAt || task.executedAt || Date.now()).getTime();
      if (staleMs < STALE_ACTIVE_MS) return;
      this.logger.warn(`任务 #${taskId} 已 ${Math.round(staleMs / 1000)}s 处于 active，判定中断后重入`);
    }

    // 1) 平台 + 账号维度限流：不判失败，重新排队
    const limit = await this.limiter.checkAndConsume(task.platform, task.accountId);
    if (!limit.allowed) {
      // 限流不判失败，但必须计数：额度耗尽时若无限重排队，
      // 每轮都写库 + 推事件 + 回写账号统计，任务永远转不了人工。
      const nextRetry = (task.retryCount ?? 0) + 1;
      const maxRetry = task.maxRetry ?? 5;
      // 限流次数回写账号：不写的话健康度看板永远看不到哪个账号在被平台限流
      await this.accounts
        .markRateLimited(task.accountId)
        .catch((e: any) => this.logger.warn(`账号 #${task.accountId} 限流统计回写失败：${e?.message || e}`));

      if (nextRetry > maxRetry) {
        await this.markFailed(
          task,
          'RATE_LIMITED',
          `连续 ${nextRetry} 次触发平台限流（${limit.used}/${limit.limit}），已转人工处理，请检查账号配额或错峰发布`,
          false,
        );
        return;
      }

      task.retryCount = nextRetry;
      task.status = 'queued';
      task.errorCode = 'RATE_LIMITED';
      task.errorMessage = `触发平台限流（${limit.used}/${limit.limit}），已自动排队重试（第 ${nextRetry} 次）`;
      await this.repo.save(task);
      this.emit(task);
      // 带上 jobId 并记录到任务上，取消 / 改期时才能精确定位队列里的 job
      const jobId = `pub-rl-${taskId}-${Date.now()}`;
      await this.queue.enqueue(QUEUE_PUBLISH, { taskId, attempt: nextRetry }, { delayMs: limit.retryAfterMs, jobId });
      task.queueJobId = jobId;
      await this.repo.save(task);
      this.logger.warn(`任务 #${taskId} 被限流，${Math.round(limit.retryAfterMs / 1000)}s 后重试`);
      return;
    }

    // 2) 取账号与凭证（凭证在内存里解密，不落任何日志）
    const account: any = await this.accounts.detail(task.accountId);
    const publisher = this.registry.get(task.platform);
    if (!publisher) {
      await this.markFailed(task, 'PLATFORM_UNSUPPORTED', `平台 ${task.platform} 未接入发布器`, false);
      return;
    }

    // 原子抢占：确认能发布后再把状态推到 active。
    // 放在限流 / 取账号之后，避免前置步骤抛错时任务被留在 active，只能等 15 分钟清扫。
    // 条件更新保证同一任务被重复投递（改期残留 job / 清扫重入）时只有一个消费者真正发布。
    const claimQb = this.repo
      .createQueryBuilder()
      .update(PublishTask)
      .set({ status: 'active', executedAt: new Date() })
      .where('id = :id', { id: taskId })
      .andWhere('status = :st', { st: task.status });
    if (task.status === 'active') {
      // 超时重入必须带 updatedAt 条件，避免两个消费者同时认为「已超时」
      claimQb.andWhere('updatedAt < :before', { before: new Date(Date.now() - STALE_ACTIVE_MS) });
    }
    const claim = await claimQb.execute();
    if (!claim.affected) {
      this.logger.log(`任务 #${taskId} 已被其他消费者抢占，跳过重复执行`);
      return;
    }

    task.status = 'active';
    task.executedAt = new Date();
    await this.repo.save(task);
    this.emit(task);

    // 3) 起：媒体合规复核 → 发布器 → 状态回写，整段兜底异常处理，
    // 否则任一步抛错都会把任务永久留在 active（重试也进不来）
    try {
      // 3) 媒体合规复核：素材可能在排队期间被替换，或审核结论已过期
      const assetKeys = this.parseKeys(task.assetKeys);
      try {
        await this.assertMediaCompliant(assetKeys);
      } catch (err: any) {
        await this.markFailed(task, 'MEDIA_BLOCKED', err?.message || '媒体审核未通过', false);
        return;
      }

      // multipart 类平台需要原始二进制：由服务层直读存储，避免容器内经公网 URL 回环拉自己
      const needsBinary = (publisher as any).uploadMode === 'multipart';
      const assetFiles = needsBinary && assetKeys.length ? await this.assets.readAssetBinaries(assetKeys) : undefined;
      const assetUrls = await this.assets.resolvePublicUrls(assetKeys);

      // 素材缺失兜底：上面两个解析方法会静默跳过「已删除 / 查不到」的素材，
      // 数量对不上说明素材已被清理；继续发布会把图片/视频内容退化成纯文本还标记成功。
      if (assetKeys.length && assetUrls.length < assetKeys.length) {
        await this.markFailed(
          task,
          'MEDIA_MISSING',
          `素材缺失（可用 ${assetUrls.length}/${assetKeys.length}），请替换素材后再发布`,
          false,
        );
        return;
      }
      if (needsBinary && assetFiles && assetKeys.length && assetFiles.length < assetKeys.length) {
        await this.markFailed(
          task,
          'MEDIA_MISSING',
          `素材文件读取失败（${assetFiles.length}/${assetKeys.length}），请检查对象存储或重新上传`,
          false,
        );
        return;
      }

      // 4) 调发布器
      const result = await publisher.publish(
        {
          taskId: task.id,
          title: task.title,
          body: task.body,
          assetKeys,
          assetUrls,
          assetFiles,
          accountUid: account?.accountUid,
        },
        {
          accountId: account.id,
          platform: account.platform,
          accountName: account.accountName,
          accountUid: account.accountUid,
          authType: account.authType,
          credential: await this.accounts.credentialOf(account.id),
        },
      );

      if (result.ok) {
        task.status = 'completed';
        task.platformPostId = result.platformPostId || null;
        task.errorCode = null;
        task.errorMessage = null;
        await this.repo.save(task);
        this.emit(task);
        await this.audit.record({
          accountId: task.accountId,
          action: 'publish.completed',
          targetType: 'publish_task',
          targetId: task.id,
          detail: { platformPostId: task.platformPostId },
        });
        // 发布成功回写账号统计：健康分与限流告警依赖这些字段，不写回则健康度永远满格
        await this.accounts
          .markPublishResult(task.accountId, true)
          .catch((e: any) => this.logger.warn(`账号 #${task.accountId} 成功统计回写失败：${e?.message || e}`));
        // 发布即获客：登记已发布内容，作为后续评论 / 私信 / 线索的归因中枢
        if (task.contentId) {
          void this.engagement
            .registerPublishedContent({
              contentId: task.contentId,
              teamId: task.teamId ?? undefined,
              accountId: task.accountId,
              platform: task.platform,
              publishedTaskId: task.id,
              title: task.title,
              body: task.body,
            })
            .catch(() => undefined);
        }
        return;
      }

      // 4) 失败：未超上限则交给队列重试，超上限转人工
      const retryCount = task.retryCount + 1;
      const exhausted = retryCount >= task.maxRetry;
      // 配置 / 凭证 / 内容为空属于确定性错误，重试多少次都一样，直接转人工
      const nonRetryable = ['APP_NOT_CONFIGURED', 'AUTH_MISSING', 'CONTENT_EMPTY'].includes(result.errorCode || '');
      const willRetry = !exhausted && !nonRetryable;
      await this.accounts
        .markPublishResult(task.accountId, false)
        .catch((e: any) => this.logger.warn(`账号 #${task.accountId} 失败统计回写失败：${e?.message || e}`));
      await this.markFailed(task, result.errorCode || 'PLATFORM_ERROR', result.message || '发布失败', willRetry, retryCount);
      if (willRetry) throw new Error(result.message || '发布失败，等待重试');
    } catch (err: any) {
      // 未捕获异常（网络、解析、存储读取）也要落状态，不能停在 active
      if (task.status === 'active' || task.status === 'queued') {
        const retryCount = task.retryCount + 1;
        const willRetry = retryCount < task.maxRetry;
        await this.markFailed(task, 'EXECUTE_ERROR', err?.message || '发布执行异常', willRetry, retryCount);
      }
      // 只有「仍需要队列重试」才向上抛；已转人工（status=manual）时吞掉异常，
      // 否则队列会继续重投，把已经标记为人工介入的任务反复执行，重试次数也会被打穿。
      if (task.status === 'failed') throw err;
    }
  }

  private async markFailed(
    task: PublishTask,
    errorCode: string,
    message: string,
    willRetry: boolean,
    retryCount?: number,
  ): Promise<void> {
    task.retryCount = retryCount ?? task.retryCount + 1;
    task.errorCode = errorCode;
    task.errorMessage = message;
    task.status = willRetry ? 'failed' : 'manual';
    await this.repo.save(task);
    this.emit(task);
    // 真实失败事件接入通知中心：
    //  - 仍会重试（willRetry）：warning 级，提示本次失败与重试进度；
    //  - 达到重试上限转人工（!willRetry）：danger 级，提示已转人工。
    // 两者均带 dedupeKey，避免重试风暴刷屏（同一任务窗口内只留一条）。
    if (willRetry) {
      void this.notifications.push({
        level: 'warning',
        category: 'publish',
        title: '发布任务失败',
        text: `任务 #${task.id}${task.title ? `（${task.title}）` : ''} 发布失败（${errorCode}），将自动重试（第 ${task.retryCount} 次）`,
        linkPath: '/publish/retry',
        source: 'publish.fail',
        teamId: task.teamId ?? undefined,
        dedupeKey: `publish.failed:${task.id}`,
      });
    } else {
      void this.notifications.push({
        level: 'danger',
        category: 'publish',
        title: '发布任务转人工',
        text: `任务 #${task.id}${task.title ? `（${task.title}）` : ''} 重试 ${task.retryCount} 次仍失败，已转人工处理（${errorCode}）`,
        linkPath: '/publish/retry',
        source: 'publish.fail',
        teamId: task.teamId ?? undefined,
        dedupeKey: `publish.manual:${task.id}`,
      });
    }
    await this.audit.record({
      accountId: task.accountId,
      action: 'publish.failed',
      targetType: 'publish_task',
      targetId: task.id,
      detail: { errorCode, message, retryCount: task.retryCount, willRetry },
    });
    this.logger.warn(`任务 #${task.id} 失败：${errorCode} ${message}`);
  }

  /* ==================== 内部 ==================== */

  private parseKeys(raw: string): string[] {
    try {
      const arr = JSON.parse(raw || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  private toView(r: PublishTask) {
    return {
      id: r.id,
      teamId: r.teamId,
      contentId: r.contentId,
      accountId: r.accountId,
      platform: r.platform,
      title: r.title,
      body: r.body,
      assetKeys: this.parseKeys(r.assetKeys),
      scheduledAt: r.scheduledAt,
      executedAt: r.executedAt,
      status: r.status,
      queueJobId: r.queueJobId,
      retryCount: r.retryCount,
      maxRetry: r.maxRetry,
      errorCode: r.errorCode,
      errorMessage: r.errorMessage,
      platformPostId: r.platformPostId,
      createdBy: r.createdBy,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };
  }
}
