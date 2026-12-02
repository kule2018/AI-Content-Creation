import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import { hostname } from 'os';
import { WorkerHeartbeat } from './entities/worker-heartbeat.entity';
import { TASK_QUEUE, type TaskQueue } from '../scheduler/task-queue';
import { RateLimiterService } from '../scheduler/rate-limiter.service';
import { RatePolicyService } from '../scheduler/rate-policy.service';
import { PublishService } from '../publish/publish.service';
import { AccountsService } from '../accounts/accounts.service';
import { EngagementService } from '../engagement/engagement.service';
import { tenantScope } from '../auth/tenant';
import type { RequestUser } from '../auth/jwt.strategy';

/** 超过该时间未心跳视为离线 */
const OFFLINE_AFTER_MS = 60_000;
const PLATFORMS = ['douyin', 'xiaohongshu', 'bilibili', 'kuaishou', 'wechat', 'weibo'];

export interface HeartbeatDto {
  workerId?: string;
  queueName?: string;
  concurrency?: number;
  processed?: number;
  failed?: number;
  status?: string;
}

/**
 * 监控服务：把「队列积压、任务失败率、平台限流率、Worker 心跳」聚合成一个 overview，
 * 并给出可直接展示的告警列表。对应非功能性要求里的「可观测」。
 */
@Injectable()
export class MonitoringService {
  constructor(
    @InjectRepository(WorkerHeartbeat) private readonly hb: Repository<WorkerHeartbeat>,
    @Inject(TASK_QUEUE) private readonly queue: TaskQueue,
    private readonly limiter: RateLimiterService,
    private readonly policy: RatePolicyService,
    private readonly publish: PublishService,
    private readonly accounts: AccountsService,
    private readonly engagement: EngagementService,
  ) {}

  /** Worker 上报心跳（不存在则注册，存在则刷新） */
  async heartbeat(dto: HeartbeatDto = {}): Promise<WorkerHeartbeat> {
    // 外部上报的 ID / 队列名做长度钳制，避免超长值触发 MySQL 截断或报错
    const workerId = String(dto.workerId || process.env.WORKER_ID || randomUUID()).slice(0, 64);
    let row = await this.hb.findOne({ where: { workerId } });
    if (!row) {
      row = this.hb.create({
        workerId,
        hostname: hostname(),
        pid: process.pid,
        queueName: String(dto.queueName || 'publish').slice(0, 64),
        concurrency: dto.concurrency ?? 1,
        startedAt: new Date(),
      });
    }
    row.lastSeenAt = new Date();
    row.status = dto.status || 'online';
    if (dto.concurrency) row.concurrency = dto.concurrency;
    if (dto.processed !== undefined) row.processed = dto.processed;
    if (dto.failed !== undefined) row.failed = dto.failed;
    return this.hb.save(row);
  }

  /** Worker 列表：超时未心跳的自动标记为离线 */
  async listWorkers(): Promise<WorkerHeartbeat[]> {
    const rows = await this.hb.find({ order: { lastSeenAt: 'DESC' } });
    const now = Date.now();
    for (const r of rows) {
      const stale = now - new Date(r.lastSeenAt).getTime() > OFFLINE_AFTER_MS;
      const next = stale ? 'offline' : 'online';
      if (r.status !== next) {
        r.status = next;
        await this.hb.save(r);
      }
    }
    return rows;
  }

  /** 主动下线（Worker 优雅退出时调用） */
  async markOffline(workerId: string): Promise<void> {
    const row = await this.hb.findOne({ where: { workerId } });
    if (row) {
      row.status = 'offline';
      await this.hb.save(row);
    }
  }

  /** 运维总览（user 为空视为系统内部调用 / 管理员） */
  async overview(user?: RequestUser) {
    const isAdmin = !user || user.role === 'admin';
    const teamId = tenantScope(user);

    // 业务指标一律按租户收敛：工作台对所有角色开放，不能把全平台数字下发到团队账号
    const [queue, publishStats, accountHealth, funnel, allWorkers] = await Promise.all([
      this.queue.stats(),
      this.publish.stats(user),
      this.accounts.healthOverview(teamId),
      this.engagement.funnel(teamId),
      this.listWorkers(),
    ]);

    // 平台限流与 Worker 实例属于全局运维信息，非管理员不展示
    const limits: any[] = [];
    if (isAdmin) {
      for (const p of PLATFORMS) {
        const usage = await this.limiter.usage(p);
        limits.push({ platform: p, ...usage });
      }
    }

    const policies = isAdmin ? await this.policy.list() : [];
    const alerts = this.buildAlerts({ queue, publishStats, accountHealth, funnel, workers: allWorkers });

    return {
      queue,
      publish: publishStats,
      accounts: accountHealth,
      engagement: funnel,
      workers: isAdmin
        ? allWorkers.map((w) => ({
            workerId: w.workerId,
            hostname: w.hostname,
            pid: w.pid,
            queueName: w.queueName,
            concurrency: w.concurrency,
            status: w.status,
            processed: w.processed,
            failed: w.failed,
            lastSeenAt: w.lastSeenAt,
            startedAt: w.startedAt,
          }))
        : [],
      limits,
      policies,
      alerts,
    };
  }

  /** 根据阈值生成告警（可直接展示在监控页） */
  private buildAlerts(ctx: {
    queue: any;
    publishStats: any;
    accountHealth: any;
    funnel: any;
    workers: WorkerHeartbeat[];
  }): { level: 'info' | 'warning' | 'danger'; text: string }[] {
    const out: { level: 'info' | 'warning' | 'danger'; text: string }[] = [];
    const manual = ctx.publishStats?.byStatus?.manual || 0;
    const failed = ctx.publishStats?.byStatus?.failed || 0;
    const delayed = ctx.queue?.delayed || 0;

    if (manual > 0) out.push({ level: 'danger', text: `${manual} 个发布任务重试达上限，需人工介入` });
    if (failed > 0) out.push({ level: 'warning', text: `${failed} 个发布任务处于失败重试中` });
    if (delayed > 50) out.push({ level: 'warning', text: `队列积压 ${delayed} 条，建议扩容 Worker` });
    if (ctx.accountHealth?.expired > 0) {
      out.push({ level: 'danger', text: `${ctx.accountHealth.expired} 个账号登录态已过期` });
    }
    if (ctx.accountHealth?.expiringSoon > 0) {
      out.push({ level: 'warning', text: `${ctx.accountHealth.expiringSoon} 个账号登录态 7 天内到期` });
    }
    if (ctx.funnel?.highRisk > 0) {
      out.push({ level: 'warning', text: `${ctx.funnel.highRisk} 条高风险评论已熔断，等待人工处理` });
    }
    const online = ctx.workers.filter((w) => w.status === 'online').length;
    if (online === 0) {
      out.push({
        level: ctx.queue.driver === 'redis' ? 'danger' : 'info',
        text: ctx.queue.driver === 'redis' ? '没有在线 Worker，队列任务不会被消费' : '内存队列模式：任务在 API 进程内执行',
      });
    }
    if (!out.length) out.push({ level: 'info', text: '当前无告警' });
    return out;
  }
}
