import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { MetricsService } from '../metrics/metrics.service';
import { AccountsService } from '../accounts/accounts.service';
import { OAuthService } from '../accounts/oauth.service';
import { AssetsService } from '../assets/assets.service';
import { StaleTaskService } from './stale-task.service';
import { EngagementService } from '../engagement/engagement.service';

const MINUTE = 60_000;

/**
 * 周期性后台任务。
 *
 * 补齐此前「全仓 0 个 cron」的缺口：数据回填、账号巡检原本只能人工点接口，
 * 导致「发布 → 数据回填 → 复盘」在时间维度上断开。
 *
 * 设计取舍：
 *  - 不引入 @nestjs/schedule，用 setInterval + 互斥标记实现，避免额外依赖；
 *  - 每个任务独立 try/catch，单个任务失败不影响其它任务，也不会打挂进程；
 *  - 启动后延迟首跑，避免与模块初始化 / 数据库播种抢资源；
 *  - SCHEDULER_ENABLED=false 可整体关闭（多实例部署时只让一个实例跑）。
 */
@Injectable()
export class CronTasksService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CronTasksService.name);
  private readonly timers: NodeJS.Timeout[] = [];
  private readonly boot: NodeJS.Timeout[] = [];
  /** 同名任务互斥，防止上一轮没跑完又起一轮 */
  private readonly running = new Set<string>();

  constructor(
    private readonly metrics: MetricsService,
    private readonly accounts: AccountsService,
    private readonly oauth: OAuthService,
    private readonly assets: AssetsService,
    private readonly stale: StaleTaskService,
    private readonly engagement: EngagementService,
  ) {}

  onModuleInit(): void {
    if (String(process.env.SCHEDULER_ENABLED ?? 'true') !== 'true') {
      this.logger.warn('定时任务已关闭（SCHEDULER_ENABLED=false）');
      return;
    }

    // 数据回填：每 30 分钟拉一次最近 7 天的已发布内容数据
    this.every('metrics-sync', 30 * MINUTE, () => this.syncMetrics(), 3 * MINUTE);
    // 账号巡检：每小时重算健康分，登录态到期会经通知中心告警
    this.every('account-patrol', 60 * MINUTE, () => this.patrolAccounts(), 5 * MINUTE);
    // OAuth 令牌续期：登录态剩余不足 2 小时的账号自动刷新，失败转通知
    this.every('oauth-token-refresh', 30 * MINUTE, () => this.refreshOAuthTokens(), 8 * MINUTE);
    // 素材清理：每天清理回收站中超过保留期（30 天）的软删素材，释放对象存储
    this.every('asset-cleanup', 24 * 60 * MINUTE, () => this.assetCleanup(), 10 * MINUTE);
    // 卡死任务清扫：每 5 分钟把「active / running 超时未推进」的任务重新入队或转人工，
    // 避免进程重启后任务永远停在「执行中」
    this.every('stale-task-sweep', 5 * MINUTE, () => this.sweepStaleTasks(), 2 * MINUTE);
    // 跟进提醒：每 6 小时扫描到期线索，按团队 / 负责人聚合推送（按天去重）
    this.every('lead-follow-up-reminder', 6 * 60 * MINUTE, () => this.remindLeadFollowUps(), 12 * MINUTE);
  }

  onModuleDestroy(): void {
    for (const t of [...this.timers, ...this.boot]) clearTimeout(t as any);
    this.timers.length = 0;
    this.boot.length = 0;
  }

  /** 注册一个周期任务，并在启动后延迟首跑一次 */
  private every(name: string, intervalMs: number, run: () => Promise<void>, firstDelayMs = intervalMs): void {
    const timer = setInterval(() => void this.guard(name, run), intervalMs);
    const boot = setTimeout(() => void this.guard(name, run), firstDelayMs);
    // 不阻止进程退出
    timer.unref?.();
    boot.unref?.();
    this.timers.push(timer);
    this.boot.push(boot);
    this.logger.log(`已注册定时任务 ${name}，周期 ${Math.round(intervalMs / MINUTE)} 分钟`);
  }

  private async guard(name: string, run: () => Promise<void>): Promise<void> {
    if (this.running.has(name)) {
      this.logger.warn(`定时任务 ${name} 上一轮尚未结束，本轮跳过`);
      return;
    }
    this.running.add(name);
    const start = Date.now();
    try {
      await run();
    } catch (e: any) {
      this.logger.error(`定时任务 ${name} 执行失败：${e?.message || e}`);
    } finally {
      this.running.delete(name);
      this.logger.log(`定时任务 ${name} 结束，耗时 ${Date.now() - start}ms`);
    }
  }

  /** 数据回填：平台未配置数据接口时逐任务返回 NOT_SUPPORTED，不影响其它任务 */
  private async syncMetrics(): Promise<void> {
    const result: any = await this.metrics.sync({ days: 7, limit: 50 }, { userName: '系统定时任务' });
    const failed = Array.isArray(result?.failures) ? result.failures.length : 0;
    const processed = result?.processed ?? result?.total ?? 0;
    this.logger.log(`数据回填：处理 ${processed} 条，失败 ${failed} 条`);
  }

  /** 账号巡检：分页遍历全部账号重算健康分，临期 / 过期由 AccountsService 内部发通知 */
  private async patrolAccounts(): Promise<void> {
    const pageSize = 100;
    const maxPages = 100; // 上限 1 万账号，防止异常数据导致死循环
    let pageNo = 1;
    let total = 0;
    let checked = 0;

    for (;;) {
      const page: any = await this.accounts.list({ page: pageNo, pageSize } as any);
      const rows: any[] = page?.list || [];
      total = Number(page?.total ?? rows.length);
      for (const row of rows) {
        if (row.status === 'disabled') continue;
        try {
          await this.accounts.check(row.id, { userName: '系统定时任务' });
          checked += 1;
        } catch (e: any) {
          this.logger.warn(`账号 ${row.id} 巡检失败：${e?.message || e}`);
        }
      }
      if (!rows.length || pageNo * pageSize >= total) break;
      if (pageNo >= maxPages) {
        this.logger.warn(`账号巡检达到分页上限（${maxPages} 页），剩余账号下一轮继续`);
        break;
      }
      pageNo += 1;
    }

    this.logger.log(`账号巡检：共 ${total} 个账号，已检查 ${checked} 个`);
  }

  /** OAuth 令牌续期：只处理 OAuth 授权且即将到期的账号，单账号失败不影响其它账号 */
  private async refreshOAuthTokens(): Promise<void> {
    const r = await this.oauth.refreshExpiring();
    if (r.checked) {
      this.logger.log(`OAuth 令牌刷新：检查 ${r.checked} 个，成功 ${r.refreshed}，失败 ${r.failed}`);
    }
  }

  /** 卡死任务清扫：发布 / 生成任务超时未推进时重新入队或转人工 */
  private async sweepStaleTasks(): Promise<void> {
    const r = await this.stale.sweep();
    if (r.publish || r.generation) {
      this.logger.warn(`卡死任务清扫：发布 ${r.publish} 条，生成 ${r.generation} 条`);
    }
  }

  /** 跟进提醒：到期线索按团队 / 负责人聚合推送通知 */
  private async remindLeadFollowUps(): Promise<void> {
    const r = await this.engagement.remindDueFollowUps();
    if (r.total) {
      this.logger.log(`跟进提醒：到期 ${r.total} 条，聚合推送 ${r.reminded} 条`);
    }
  }

  /** 素材清理：每天执行冷存储与版本清理策略——热素材超期转冷、版本数超限裁剪、回收站超期彻底删除 */
  private async assetCleanup(): Promise<void> {
    const result: any = await this.assets.applyStoragePolicy({ userName: '系统定时任务' });
    this.logger.log(
      `素材清理：转冷 ${result?.coldMoved ?? 0}，清理版本 ${result?.versionsPurged ?? 0}，` +
        `回收站 ${result?.trashPurged ?? 0}，错误 ${result?.errors?.length ?? 0}`,
    );
  }
}
