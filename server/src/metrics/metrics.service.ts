import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, In, Repository } from 'typeorm';
import { PublishMetric } from './entities/publish-metric.entity';
import { PublishTask } from '../publish/entities/publish-task.entity';
import { MetricQueryDto, MetricSummaryQueryDto, SyncMetricsDto } from './dto/metrics.dto';
import { AccountsService } from '../accounts/accounts.service';
import { PublisherRegistry } from '../publish/publishers/publisher.registry';
import { AuditService } from '../common/audit/audit.service';
import { TeamsService } from '../auth/teams.service';
import { assertTeam } from '../auth/tenant';
import { toPageResult, toSkipTake } from '../common/pagination';
import type { RequestUser } from '../auth/jwt.strategy';

/** 超过这个时长没回填，视为「数据过期」 */
const STALE_MS = 24 * 60 * 60 * 1000;

export interface SyncFailure {
  taskId: number;
  platform: string;
  errorCode?: string;
  reason: string;
}

/**
 * 数据回填服务。
 *
 * 数据来源只有一条：平台发布器的 `fetchStats()`（真实开放平台数据接口）。
 * 发布器未配置数据接口 / 平台返回错误时，记录失败原因并保持旧快照，
 * 不会用随机数或估算值填充指标。
 */
@Injectable()
export class MetricsService {
  private readonly logger = new Logger(MetricsService.name);

  constructor(
    @InjectRepository(PublishMetric) private readonly metrics: Repository<PublishMetric>,
    @InjectRepository(PublishTask) private readonly tasks: Repository<PublishTask>,
    private readonly accounts: AccountsService,
    private readonly registry: PublisherRegistry,
    private readonly audit: AuditService,
    private readonly teams: TeamsService,
  ) {}

  /**
   * 触发一次数据回填：默认拉最近 7 天完成的、有平台内容 ID 的任务。
   * 单个任务失败不影响其它任务，失败原因逐个返回，便于定位是「平台没开数据接口」还是「凭证过期」。
   */
  async sync(dto: SyncMetricsDto, operator?: { userId?: number; userName?: string }) {
    const days = dto.days ?? 7;
    const limit = dto.limit ?? 50;
    // 本轮开始时间：用于识别「回填期间已有更新的快照」，避免旧轮覆盖新值
    const startedAt = new Date();

    const qb = this.tasks
      .createQueryBuilder('t')
      .where('t.status = :st', { st: 'completed' })
      .andWhere('t.platformPostId IS NOT NULL');

    if (dto.taskIds?.length) {
      qb.andWhere('t.id IN (:...ids)', { ids: dto.taskIds });
    } else {
      const since = new Date(Date.now() - days * 86_400_000);
      qb.andWhere(
        new Brackets((w) => {
          w.where('t.executedAt >= :since', { since }).orWhere('(t.executedAt IS NULL AND t.updatedAt >= :since)', { since });
        }),
      );
    }
    if (dto.teamId) {
      const tids = await this.teams.scopeIds(Number(dto.teamId));
      qb.andWhere('t.teamId IN (:...tids)', { tids });
    }

    const list = await qb.orderBy('t.executedAt', 'DESC').take(limit).getMany();
    const failures: SyncFailure[] = [];
    let success = 0;

    for (const task of list) {
      const publisher = this.registry.get(task.platform);
      if (!publisher) {
        failures.push({ taskId: task.id, platform: task.platform, reason: '平台发布器未注册，无法回填' });
        continue;
      }
      try {
        const account: any = await this.accounts.detail(task.accountId);
        const credential = await this.accounts.credentialOf(task.accountId);
        const stats = await publisher.fetchStats(
          {
            accountId: account.id,
            platform: account.platform,
            accountName: account.accountName,
            accountUid: account.accountUid,
            authType: account.authType,
            credential,
          },
          task.platformPostId,
        );
        if (!stats.ok) {
          failures.push({
            taskId: task.id,
            platform: task.platform,
            errorCode: stats.errorCode,
            reason: stats.message || '平台未返回数据',
          });
          continue;
        }
        await this.upsert(task, stats, startedAt);
        success += 1;
      } catch (e: any) {
        failures.push({ taskId: task.id, platform: task.platform, reason: e?.message || '回填失败' });
      }
    }

    const result = {
      total: list.length,
      success,
      failed: failures.length,
      failures: failures.slice(0, 20),
      syncedAt: new Date(),
    };
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'metrics.sync',
      targetType: 'metrics',
      detail: { ...result, failures: result.failures.length },
    });
    this.logger.log(`数据回填完成：成功 ${success}/${list.length}，失败 ${failures.length}`);
    return result;
  }

  /** 汇总（复盘页顶部指标）：区间内最新快照的合计与互动率 */
  async summary(query: MetricSummaryQueryDto) {
    const days = query.days ?? 30;
    const qb = this.metrics
      .createQueryBuilder('m')
      .where('m.fetchedAt >= :since', { since: new Date(Date.now() - days * 86_400_000) });
    if (query.teamId) {
      const tids = await this.teams.scopeIds(Number(query.teamId));
      qb.andWhere('m.teamId IN (:...tids)', { tids });
    }

    const rows = await qb.getMany();
    const totals = rows.reduce(
      (acc, r) => {
        acc.views += r.views || 0;
        acc.likes += r.likes || 0;
        acc.comments += r.comments || 0;
        acc.shares += r.shares || 0;
        acc.collects += r.collects || 0;
        return acc;
      },
      { views: 0, likes: 0, comments: 0, shares: 0, collects: 0 },
    );
    const interactions = totals.likes + totals.comments + totals.shares + totals.collects;
    const engagementRate = totals.views > 0 ? Number(((interactions / totals.views) * 100).toFixed(2)) : 0;

    const platformMap = new Map<string, any>();
    for (const r of rows) {
      const item = platformMap.get(r.platform) || {
        platform: r.platform,
        items: 0,
        views: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        collects: 0,
      };
      item.items += 1;
      item.views += r.views || 0;
      item.likes += r.likes || 0;
      item.comments += r.comments || 0;
      item.shares += r.shares || 0;
      item.collects += r.collects || 0;
      platformMap.set(r.platform, item);
    }

    const latest = rows.reduce<Date | null>(
      (max, r) => (!r.fetchedAt ? max : !max || r.fetchedAt > max ? r.fetchedAt : max),
      null,
    );

    return {
      days,
      items: rows.length,
      totals: { ...totals, interactions },
      engagementRate,
      byPlatform: [...platformMap.values()].sort((a, b) => b.views - a.views),
      latestFetchedAt: latest,
    };
  }

  /** 指标列表（含任务标题），支持平台 / 账号 / 数据新鲜度筛选 */
  async list(query: MetricQueryDto) {
    const qb = this.metrics.createQueryBuilder('m');
    if (query.platform) qb.andWhere('m.platform = :pf', { pf: query.platform });
    if (query.accountId) qb.andWhere('m.accountId = :aid', { aid: query.accountId });
    if (query.teamId) {
      const tids = await this.teams.scopeIds(Number(query.teamId));
      qb.andWhere('m.teamId IN (:...tids)', { tids });
    }
    if (query.status === 'stale') {
      qb.andWhere(
        new Brackets((w) => {
          w.where('m.fetchedAt IS NULL').orWhere('m.fetchedAt < :before', { before: new Date(Date.now() - STALE_MS) });
        }),
      );
    } else if (query.status === 'synced') {
      qb.andWhere('m.fetchedAt >= :before', { before: new Date(Date.now() - STALE_MS) });
    }

    const { skip, take } = toSkipTake(query);
    const [rows, total] = await qb.orderBy('m.updatedAt', 'DESC').skip(skip).take(take).getManyAndCount();

    // 一次性取任务标题，避免 N+1
    const taskIds = rows.map((r) => r.taskId);
    const tasks = taskIds.length ? await this.tasks.find({ where: { id: In(taskIds) } }) : [];
    const titleMap = new Map(tasks.map((t) => [t.id, t.title]));

    const list = rows.map((r) => ({
      ...r,
      title: titleMap.get(r.taskId) || '',
      stale: !r.fetchedAt || Date.now() - new Date(r.fetchedAt).getTime() > STALE_MS,
    }));
    return toPageResult(list, total, query);
  }

  /** 单个任务的最新指标 */
  async byTask(taskId: number, user?: RequestUser) {
    const row = await this.metrics.findOne({ where: { taskId } });
    if (!row) throw new NotFoundException('该任务还没有回填数据');
    await assertTeam(user, row.teamId, this.teams, '无权查看其他团队的指标');
    return row;
  }

  /* ==================== 内部 ==================== */

  /** 覆盖式写入：只覆盖平台真实返回的字段，未返回的保留旧值 */
  private async upsert(task: PublishTask, stats: any, startedAt?: Date): Promise<void> {
    let row = await this.metrics.findOne({ where: { taskId: task.id } });
    if (!row) row = this.metrics.create({ taskId: task.id, views: 0, likes: 0, comments: 0, shares: 0, collects: 0, followers: 0 });

    // 并发保护：本轮开始后若已有更新的写入（另一轮定时同步 / 人工同步），
    // 不能让较旧的一轮把新快照覆盖回旧值，同时把 fetchedAt 刷成「刚刚同步」。
    if (startedAt && row.fetchedAt && new Date(row.fetchedAt).getTime() > startedAt.getTime()) {
      return;
    }

    row.teamId = task.teamId ?? null;
    row.contentId = task.contentId ?? null;
    row.accountId = task.accountId;
    row.platform = task.platform;
    row.platformPostId = task.platformPostId;

    const num = (v: any, fallback: number) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
    row.views = num(stats.views, row.views);
    row.likes = num(stats.likes, row.likes);
    row.comments = num(stats.comments, row.comments);
    row.shares = num(stats.shares, row.shares);
    row.collects = num(stats.collects, row.collects);
    row.followers = num(stats.followers, row.followers);
    row.raw = typeof stats.raw === 'string' ? stats.raw : JSON.stringify(stats.raw ?? '').slice(0, 4000);
    row.fetchedAt = new Date();

    await this.metrics.save(row);
  }
}
