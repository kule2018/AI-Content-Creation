import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, In, Repository } from 'typeorm';
import { PublishTask } from '../publish/entities/publish-task.entity';
import { PublishMetric } from '../metrics/entities/publish-metric.entity';
import { Content } from '../content/entities/content.entity';
import { EngagementComment } from '../engagement/entities/engagement-comment.entity';
import { EngagementSession } from '../engagement/entities/engagement-session.entity';
import { Lead } from '../engagement/entities/lead.entity';
import { Account } from '../accounts/entities/account.entity';
import { PublishService } from '../publish/publish.service';
import { AccountsService } from '../accounts/accounts.service';
import { EngagementService } from '../engagement/engagement.service';
import { ContentService } from '../content/content.service';
import { platformLabel } from '../common/constants';

/** 趋势天数选项 */
const RANGE_DAYS = { '7': 7, '30': 30, '90': 90 } as const;
type RangeKey = keyof typeof RANGE_DAYS;

/**
 * 数据复盘（BI 聚合）。
 *
 * 数据来源均为系统内已留存的业务数据：发布任务、内容、互动评论、私信、线索、账号健康。
 * 所有指标只读聚合，不写业务表；多租户下通过 teamId 做团队隔离（父团队可见子孙团队）。
 */
@Injectable()
export class AnalyticsService {
  constructor(
    @InjectRepository(PublishTask) private readonly tasks: Repository<PublishTask>,
    @InjectRepository(Content) private readonly contents: Repository<Content>,
    @InjectRepository(EngagementComment) private readonly comments: Repository<EngagementComment>,
    @InjectRepository(EngagementSession) private readonly sessions: Repository<EngagementSession>,
    @InjectRepository(Lead) private readonly leads: Repository<Lead>,
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    @InjectRepository(PublishMetric) private readonly metrics: Repository<PublishMetric>,
    private readonly publish: PublishService,
    private readonly accountSvc: AccountsService,
    private readonly engagement: EngagementService,
    private readonly contentSvc: ContentService,
  ) {}

  /** 概览：把各模块指标拼成一张「运营驾驶舱」 */
  async overview(teamId?: number) {
    const teamFilter: any = teamId ? { teamId } : {};

    const [publishStats, accountHealth, funnel, contentAgg, commentCount, repliedCount, sessionCount, leadCount, qualifiedCount] =
      await Promise.all([
        this.publish.stats(undefined, teamId),
        this.accountSvc.healthOverview(teamId),
        this.engagement.funnel(teamId),
        this.contentSvc.stats(teamId),
        this.comments.count({ where: teamFilter }),
        this.comments.count({ where: { ...teamFilter, replied: true } }),
        this.sessions.count({ where: teamFilter }),
        this.leads.count({ where: teamFilter }),
        this.leads.count({ where: { ...teamFilter, contactStatus: 'qualified' } }),
      ]);

    const byPlatform = await this.byPlatform(teamId);
    const statusDist = publishStats.byStatus || {};
    const contentDist = contentAgg.byReviewStatus || {};

    return {
      summary: {
        published: publishStats.total,
        successRate: publishStats.successRate,
        contents: contentAgg.total,
        comments: commentCount,
        replied: repliedCount,
        leads: leadCount,
        qualified: qualifiedCount,
        sessions: sessionCount,
        abnormalAccounts: accountHealth.abnormal || 0,
      },
      funnel,
      byPlatform,
      statusDist,
      contentDist,
      accounts: accountHealth,
      range: 30,
    };
  }

  /** 各平台发布量对比 */
  private async byPlatform(teamId?: number): Promise<{ platform: string; label: string; count: number }[]> {
    const qb = this.tasks.createQueryBuilder('t');
    qb.select('t.platform', 'platform').addSelect('COUNT(*)', 'count').groupBy('t.platform');
    if (teamId) qb.where('t.teamId = :tid', { tid: teamId });
    const rows = await qb.getRawMany();
    return rows.map((r) => ({ platform: r.platform, label: platformLabel(r.platform), count: Number(r.count) }));
  }

  /** 趋势：按天聚合发布完成数 / 互动数 / 线索数 */
  async trend(range: number = 30, teamId?: number): Promise<{ date: string; published: number; comments: number; leads: number }[]> {
    const days = RANGE_DAYS[(String(range) as RangeKey)] ?? 30;
    const from = new Date();
    from.setDate(from.getDate() - days + 1);
    const fromStr = from.toISOString().slice(0, 10);

    const published = await this.dailyCount(this.tasks, 't', teamId, fromStr);
    const comments = await this.dailyCount(this.comments, 'c', teamId, fromStr);
    const leads = await this.dailyCount(this.leads, 'l', teamId, fromStr);

    const map = new Map<string, any>();
    for (let i = 0; i < days; i++) {
      const d = new Date(from);
      d.setDate(d.getDate() + i);
      const key = d.toISOString().slice(0, 10);
      map.set(key, { date: key, published: 0, comments: 0, leads: 0 });
    }
    const fill = (rows: any[], key: 'published' | 'comments' | 'leads') => {
      for (const r of rows) {
        const date = (r.d || '').slice(0, 10);
        if (map.has(date)) map.get(date)[key] = Number(r.c);
      }
    };
    fill(published, 'published');
    fill(comments, 'comments');
    fill(leads, 'leads');

    return Array.from(map.values());
  }

  /** 按天计数（QueryBuilder，兼容 MySQL/Postgres） */
  private async dailyCount(repo: Repository<any>, alias: string, teamId: number | undefined, fromStr: string) {
    const qb = repo.createQueryBuilder(alias);
    qb.select(`DATE(${alias}.createdAt)`, 'd')
      .addSelect('COUNT(*)', 'c')
      .groupBy(`DATE(${alias}.createdAt)`);
    qb.where(`DATE(${alias}.createdAt) >= :from`, { from: fromStr });
    if (teamId) qb.andWhere(`${alias}.teamId = :tid`, { tid: teamId });
    return qb.getRawMany();
  }

  /** 导出：CSV（扁平指标表）或 JSON（结构化） */
  async export(format: 'csv' | 'json' = 'csv', teamId?: number): Promise<string | object> {
    const [ov, trend, byAccount] = await Promise.all([
      this.overview(teamId),
      this.trend(30, teamId),
      this.byAccount(30, teamId),
    ]);

    if (format === 'json') {
      return { summary: ov.summary, funnel: ov.funnel, byPlatform: ov.byPlatform, byAccount, trend };
    }

    const lines: string[] = ['section,metric,value'];
    const s = ov.summary as Record<string, any>;
    for (const [k, v] of Object.entries(s)) lines.push(`概览,${k},${v}`);
    const f = ov.funnel as Record<string, any>;
    for (const [k, v] of Object.entries(f)) lines.push(`漏斗,${k},${v}`);
    for (const p of ov.byPlatform) lines.push(`平台,${p.label},${p.count}`);
    for (const a of byAccount) lines.push(`账号,${a.accountName}(${a.platform}),${a.successRate}%`);
    return lines.join('\n');
  }

  /** 归因报表：线索全链路来源（内容 → 互动 → 私信 → 线索） */
  async attribution(teamId?: number, days: number = 30): Promise<any[]> {
    const qb = this.leads
      .createQueryBuilder('l')
      .leftJoin(Account, 'a', 'a.id = l.sourceAccountId')
      .leftJoin(Content, 'c', 'c.id = l.sourceContentId')
      .select('l.id', 'id')
      .addSelect('l.sourcePlatform', 'platform')
      .addSelect('a.accountName', 'accountName')
      .addSelect('c.title', 'contentTitle')
      .addSelect('l.sourceCommentId', 'commentId')
      .addSelect('l.sourceSessionId', 'sessionId')
      .addSelect('l.contactStatus', 'status')
      .addSelect('l.consentFlag', 'consent')
      .addSelect('l.stopFlag', 'stop')
      .addSelect('l.assignedName', 'owner')
      .addSelect('l.createdAt', 'createdAt')
      .orderBy('l.createdAt', 'DESC')
      .limit(200);
    if (teamId) qb.where('l.teamId = :tid', { tid: teamId });
    if (days && days > 0) {
      const from = new Date();
      from.setDate(from.getDate() - days + 1);
      qb.andWhere('l.createdAt >= :from', { from });
    }
    const rows = await qb.getRawMany();
    return rows.map((r) => ({
      id: r.id,
      platform: r.platform,
      accountName: r.accountName,
      contentTitle: r.contentTitle,
      commentId: r.commentId,
      sessionId: r.sessionId,
      status: r.status,
      consent: !!r.consent,
      stop: !!r.stop,
      owner: r.owner,
      createdAt: r.createdAt,
    }));
  }

  /** 发布状态分布（按账号维度） */
  async byAccount(range: number = 30, teamId?: number) {
    const qb = this.tasks.createQueryBuilder('t')
      .leftJoin(Account, 'a', 'a.id = t.accountId')
      .select('a.accountName', 'accountName')
      .addSelect('a.platform', 'platform')
      .addSelect('COUNT(*)', 'total')
      .addSelect('SUM(CASE WHEN t.status = \'completed\' THEN 1 ELSE 0 END)', 'completed')
      .groupBy('a.accountName')
      .addGroupBy('a.platform');
    if (teamId) qb.where('t.teamId = :tid', { tid: teamId });
    const rows = await qb.getRawMany();
    return rows.map((r) => ({
      accountName: r.accountName,
      platform: r.platform,
      total: Number(r.total),
      completed: Number(r.completed),
      successRate: r.total ? Math.round((Number(r.completed) / Number(r.total)) * 100) : 0,
    }));
  }

  /**
   * 内容数据回流（按内容聚合发布结果）。
   *
   * 把 publish_metrics（任务级快照）按 contentId 聚合为「内容级表现」，
   * 并关联该内容带来的线索数，形成「选题 → 创作 → 发布 → 复盘」的闭环；
   * 同时给出按 topic 的汇总，便于选题层复盘。只读聚合，不写业务表。
   */
  async contentPerformance(teamId?: number, days = 30) {
    const since = new Date(Date.now() - days * 86_400_000);
    const qb = this.metrics
      .createQueryBuilder('m')
      .where('m.contentId IS NOT NULL')
      .andWhere('m.fetchedAt >= :since', { since });
    if (teamId) qb.andWhere('m.teamId = :tid', { tid: teamId });

    const metrics = await qb.getMany();

    // 1) 按 contentId 汇总指标
    const map = new Map<
      number,
      {
        contentId: number;
        tasks: number;
        platforms: Set<string>;
        views: number;
        likes: number;
        comments: number;
        shares: number;
        collects: number;
        followers: number;
        lastFetchedAt: Date | null;
      }
    >();
    for (const r of metrics) {
      const cid = r.contentId as number;
      let it = map.get(cid);
      if (!it) {
        it = {
          contentId: cid,
          tasks: 0,
          platforms: new Set<string>(),
          views: 0,
          likes: 0,
          comments: 0,
          shares: 0,
          collects: 0,
          followers: 0,
          lastFetchedAt: null,
        };
        map.set(cid, it);
      }
      it.tasks += 1;
      it.platforms.add(r.platform);
      it.views += r.views || 0;
      it.likes += r.likes || 0;
      it.comments += r.comments || 0;
      it.shares += r.shares || 0;
      it.collects += r.collects || 0;
      it.followers += r.followers || 0;
      if (r.fetchedAt && (!it.lastFetchedAt || r.fetchedAt > it.lastFetchedAt)) it.lastFetchedAt = r.fetchedAt;
    }

    const contentIds = [...map.keys()];
    const contents = contentIds.length ? await this.contents.find({ where: { id: In(contentIds) } }) : [];
    const cMap = new Map(contents.map((c) => [c.id, c]));

    // 2) 内容带来的线索数（归因：leads.sourceContentId）
    const leadMap = new Map<number, number>();
    if (contentIds.length) {
      const leadRows = await this.leads
        .createQueryBuilder('l')
        .select('l.sourceContentId', 'cid')
        .addSelect('COUNT(*)', 'c')
        .where('l.sourceContentId IN (:...ids)', { ids: contentIds })
        .groupBy('l.sourceContentId')
        .getRawMany();
      for (const r of leadRows) leadMap.set(Number(r.cid), Number(r.c));
    }

    const list = [...map.values()]
      .map((it) => {
        const c = cMap.get(it.contentId);
        const interactions = it.likes + it.comments + it.shares + it.collects;
        return {
          contentId: it.contentId,
          title: c?.title || `#${it.contentId}`,
          topic: c?.topic || '',
          reviewStatus: c?.reviewStatus || '',
          platforms: [...it.platforms],
          tasks: it.tasks,
          views: it.views,
          likes: it.likes,
          comments: it.comments,
          shares: it.shares,
          collects: it.collects,
          followers: it.followers,
          interactions,
          engagementRate: it.views > 0 ? Number(((interactions / it.views) * 100).toFixed(2)) : 0,
          leads: leadMap.get(it.contentId) || 0,
          lastFetchedAt: it.lastFetchedAt,
        };
      })
      .sort((a, b) => b.views - a.views);

    const totals = list.reduce(
      (acc, r) => {
        acc.contents += 1;
        acc.tasks += r.tasks;
        acc.views += r.views;
        acc.likes += r.likes;
        acc.comments += r.comments;
        acc.shares += r.shares;
        acc.collects += r.collects;
        acc.followers += r.followers;
        acc.interactions += r.interactions;
        acc.leads += r.leads;
        return acc;
      },
      { contents: 0, tasks: 0, views: 0, likes: 0, comments: 0, shares: 0, collects: 0, followers: 0, interactions: 0, leads: 0 },
    );

    // 3) 按选题汇总（选题层复盘）
    const topicMap = new Map<string, { topic: string; contents: number; views: number; interactions: number; leads: number }>();
    for (const r of list) {
      const key = r.topic || '未归类';
      const it = topicMap.get(key) || { topic: key, contents: 0, views: 0, interactions: 0, leads: 0 };
      it.contents += 1;
      it.views += r.views;
      it.interactions += r.interactions;
      it.leads += r.leads;
      topicMap.set(key, it);
    }
    const byTopic = [...topicMap.values()].sort((a, b) => b.views - a.views);

    return {
      days,
      items: list.length,
      totals,
      engagementRate: totals.views > 0 ? Number(((totals.interactions / totals.views) * 100).toFixed(2)) : 0,
      list,
      byTopic,
    };
  }

  /**
   * 内容数据回流导出（CSV / JSON）：复用 contentPerformance 的聚合结果，
   * 仅对内容级明细 list 做序列化，便于离线复盘与留档。
   */
  async contentPerformanceExport(format: 'csv' | 'json', teamId?: number, days = 30): Promise<string> {
    const data = await this.contentPerformance(teamId, days);
    const rows = data.list || [];
    if (format === 'json') {
      return JSON.stringify({ days, total: rows.length, items: rows, byTopic: data.byTopic }, null, 2);
    }
    const headers = [
      'contentId', 'title', 'topic', 'reviewStatus', 'tasks', 'platforms',
      'views', 'likes', 'comments', 'shares', 'collects', 'followers',
      'interactions', 'engagementRate', 'leads', 'lastFetchedAt',
    ];
    const esc = (v: any) => {
      const s = v == null ? '' : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [headers.join(',')];
    for (const r of rows) {
      lines.push(headers.map((h) => esc((r as any)[h])).join(','));
    }
    lines.push(''); // 末尾换行，规避部分解析器漏读最后一行
    return lines.join('\n');
  }

  /**
   * 多平台版本效果复盘：把「用差异化版本」与「原样分发」放在同一张表里对比。
   *
   * 数据来源：publish_tasks.variantPlatform（分发时落的归因标记）+ publish_metrics（平台回填快照）。
   * 严格不造假：没有回填数据时互动率与提升幅度返回 null，前端显示「暂无回填数据」而不是 0。
   */
  async variantPerformance(teamId?: number, days = 30) {
    const periodDays = [7, 30, 90].includes(Number(days)) ? Number(days) : 30;
    const since = new Date(Date.now() - periodDays * 86_400_000);

    const qb = this.tasks
      .createQueryBuilder('t')
      .where('t.createdAt >= :since', { since })
      .andWhere('t.contentId IS NOT NULL');
    if (teamId) qb.andWhere('t.teamId = :tid', { tid: teamId });
    const tasks = await qb.getMany();

    const ids = tasks.map((t) => t.id);
    const metrics = ids.length
      ? await this.metrics.createQueryBuilder('m').where('m.taskId IN (:...ids)', { ids }).getMany()
      : [];
    const metricMap = new Map(metrics.map((m) => [m.taskId, m]));

    type Group = { tasks: number; completed: number; withMetrics: number; views: number; interactions: number };
    const empty = (): Group => ({ tasks: 0, completed: 0, withMetrics: 0, views: 0, interactions: 0 });
    const groups = new Map<string, Group>();
    for (const t of tasks) {
      const used = t.variantPlatform ? 'variant' : 'original';
      const key = `${t.platform}|${used}`;
      const g = groups.get(key) || empty();
      g.tasks += 1;
      if (t.status === 'completed') g.completed += 1;
      const m = metricMap.get(t.id);
      if (m) {
        g.withMetrics += 1;
        g.views += m.views || 0;
        g.interactions += (m.likes || 0) + (m.comments || 0) + (m.shares || 0) + (m.collects || 0);
      }
      groups.set(key, g);
    }

    const rate = (g: Group): number | null =>
      g.withMetrics > 0 && g.views > 0 ? Number(((g.interactions / g.views) * 100).toFixed(2)) : null;

    const platforms = [...new Set(tasks.map((t) => t.platform))];
    const list = platforms
      .map((platform) => {
        const v = groups.get(`${platform}|variant`) || empty();
        const o = groups.get(`${platform}|original`) || empty();
        const variantRate = rate(v);
        const originalRate = rate(o);
        const totalTasks = v.tasks + o.tasks;
        const coverage = totalTasks ? Number(((v.tasks / totalTasks) * 100).toFixed(1)) : 0;
        const lift =
          variantRate != null && originalRate != null ? Number((variantRate - originalRate).toFixed(2)) : null;

        let suggestion = '';
        if (coverage < 50) suggestion = `仅 ${coverage}% 的任务使用平台版本，建议先补齐该平台版本`;
        else if (lift == null) suggestion = '平台数据尚未回填，完成「数据回填」后再对比互动率';
        else if (lift > 0) suggestion = `版本互动率高出原稿 ${lift} 个百分点，可继续沿用当前文风`;
        else if (lift < 0) suggestion = `版本互动率低于原稿 ${Math.abs(lift)} 个百分点，建议复查标题与开头`;
        else suggestion = '版本与原稿互动率持平，可调整文风后继续观察';

        return {
          platform,
          label: platformLabel(platform),
          variantTasks: v.tasks,
          originalTasks: o.tasks,
          coverage,
          variantCompleted: v.completed,
          originalCompleted: o.completed,
          variantViews: v.views,
          originalViews: o.views,
          withMetrics: v.withMetrics + o.withMetrics,
          variantEngagementRate: variantRate,
          originalEngagementRate: originalRate,
          lift,
          suggestion,
        };
      })
      .sort((a, b) => b.variantTasks + b.originalTasks - (a.variantTasks + a.originalTasks));

    const totals = list.reduce(
      (acc, r) => {
        acc.tasks += r.variantTasks + r.originalTasks;
        acc.variantTasks += r.variantTasks;
        acc.originalTasks += r.originalTasks;
        acc.withMetrics += r.withMetrics;
        acc.views += r.variantViews + r.originalViews;
        return acc;
      },
      { tasks: 0, variantTasks: 0, originalTasks: 0, withMetrics: 0, views: 0 },
    );
    const coverage = totals.tasks ? Number(((totals.variantTasks / totals.tasks) * 100).toFixed(1)) : 0;
    const comparable = list.filter((r) => r.lift != null);
    const avgLift = comparable.length
      ? Number((comparable.reduce((s, r) => s + (r.lift || 0), 0) / comparable.length).toFixed(2))
      : null;

    const hints: string[] = [];
    if (!tasks.length) hints.push('所选周期暂无内容分发任务，先在创作台完成「审核通过 → 发布」。');
    if (!metrics.length) hints.push('暂无已回填的指标快照：互动率与提升幅度留空，请先在「数据回填」同步平台数据。');
    if (tasks.length && !totals.variantTasks) {
      hints.push('本周期全部使用原稿分发，可到「多平台版本」生成差异化版本后再观察效果。');
    }

    return {
      days: periodDays,
      totals: { ...totals, coverage, avgLift, platforms: list.length },
      list,
      hints,
      insufficientData: metrics.length === 0,
    };
  }
}
