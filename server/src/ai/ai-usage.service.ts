import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { AiUsageLog } from './entities/ai-usage-log.entity';
import { AiModel } from './entities/ai-model.entity';
import { UsageQueryDto, UsageSummaryQueryDto } from './dto/usage.dto';
import { toPageResult, toSkipTake } from '../common/pagination';
import { NotificationsService } from '../notifications/notifications.service';
import { SettingsService } from '../settings/settings.service';

/** 单价缓存时长：改价后最多 60s 生效，避免每次调用都查库 */
const PRICE_TTL_MS = 60_000;

export interface UsageRecordInput {
  teamId?: number;
  providerId?: number;
  modelKey: string;
  scene: string;
  usage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number };
  latencyMs?: number;
  success?: boolean;
  createdBy?: string;
}

/**
 * AI 用量与成本核算。
 *
 * - 每次调用记一条 `ai_usage_logs`，成本按模型配置的「元 / 千 token」单价估算；
 * - 汇总按天 / 模型 / 场景聚合，供成本看板使用；
 * - 超过团队日 token 配额时落一条通知（不硬拦调用，避免线上业务被成本开关打断）。
 */
@Injectable()
export class AiUsageService {
  private readonly logger = new Logger(AiUsageService.name);
  private readonly priceCache = new Map<string, { input: number; output: number; at: number }>();

  constructor(
    @InjectRepository(AiUsageLog) private readonly logs: Repository<AiUsageLog>,
    @InjectRepository(AiModel) private readonly models: Repository<AiModel>,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService,
    private readonly settings: SettingsService,
  ) {}

  /** 记录一次调用。任何异常只记日志，绝不影响主调用链 */
  async record(input: UsageRecordInput): Promise<void> {
    try {
      const promptTokens = Number(input.usage?.promptTokens || 0);
      const completionTokens = Number(input.usage?.completionTokens || 0);
      const totalTokens = Number(input.usage?.totalTokens || promptTokens + completionTokens);
      const { input: inPrice, output: outPrice } = await this.priceOf(input.modelKey);
      const cost = (promptTokens / 1000) * inPrice + (completionTokens / 1000) * outPrice;

      await this.logs.save(
        this.logs.create({
          teamId: input.teamId ?? null,
          providerId: input.providerId ?? null,
          modelKey: input.modelKey || 'unknown',
          scene: input.scene || 'invoke',
          promptTokens,
          completionTokens,
          totalTokens,
          latencyMs: Math.max(0, Math.round(input.latencyMs || 0)),
          cost: Number(cost.toFixed(6)),
          success: input.success !== false,
          createdBy: input.createdBy || null,
        }),
      );

      if (input.teamId) {
        void this.enforceQuota(input.teamId);
        void this.enforceMonthlyCost(input.teamId);
      }
    } catch (err: any) {
      this.logger.warn(`AI 用量记录失败：${err?.message || err}`);
    }
  }

  /** 区间汇总：总计 + 按天 / 按模型 / 按场景 */
  async summary(query: UsageSummaryQueryDto) {
    const days = Number(query.days || 30);
    const since = this.startOfDay(days - 1);

    const base = (alias = 'l') => {
      const qb = this.logs.createQueryBuilder(alias).where(`${alias}.createdAt >= :since`, { since });
      if (query.teamId) qb.andWhere(`${alias}.teamId = :teamId`, { teamId: Number(query.teamId) });
      return qb;
    };

    const totalsRaw = await base()
      .select('COUNT(*)', 'calls')
      .addSelect('COALESCE(SUM(l.promptTokens), 0)', 'promptTokens')
      .addSelect('COALESCE(SUM(l.completionTokens), 0)', 'completionTokens')
      .addSelect('COALESCE(SUM(l.totalTokens), 0)', 'totalTokens')
      .addSelect('COALESCE(SUM(l.cost), 0)', 'cost')
      .addSelect('COALESCE(AVG(l.latencyMs), 0)', 'avgLatency')
      .getRawOne();

    const byDay = await base()
      .select("DATE_FORMAT(l.createdAt, '%Y-%m-%d')", 'date')
      .addSelect('COUNT(*)', 'calls')
      .addSelect('COALESCE(SUM(l.totalTokens), 0)', 'totalTokens')
      .addSelect('COALESCE(SUM(l.cost), 0)', 'cost')
      .groupBy('date')
      .orderBy('date', 'ASC')
      .getRawMany();

    const byModel = await base()
      .select('l.modelKey', 'modelKey')
      .addSelect('COUNT(*)', 'calls')
      .addSelect('COALESCE(SUM(l.promptTokens), 0)', 'promptTokens')
      .addSelect('COALESCE(SUM(l.completionTokens), 0)', 'completionTokens')
      .addSelect('COALESCE(SUM(l.totalTokens), 0)', 'totalTokens')
      .addSelect('COALESCE(SUM(l.cost), 0)', 'cost')
      .groupBy('l.modelKey')
      .orderBy('totalTokens', 'DESC')
      .getRawMany();

    const byScene = await base()
      .select('l.scene', 'scene')
      .addSelect('COUNT(*)', 'calls')
      .addSelect('COALESCE(SUM(l.totalTokens), 0)', 'totalTokens')
      .addSelect('COALESCE(SUM(l.cost), 0)', 'cost')
      .groupBy('l.scene')
      .orderBy('totalTokens', 'DESC')
      .getRawMany();

    // 当日配额：用于看板顶部提示（优先团队配置，回退全局默认）
    const { dailyTokens: quota } = await this.settings.getAiQuota(query.teamId);
    let usedToday = 0;
    if (query.teamId) {
      const todayRaw = await this.logs
        .createQueryBuilder('l')
        .select('COALESCE(SUM(l.totalTokens), 0)', 'n')
        .where('l.teamId = :teamId', { teamId: Number(query.teamId) })
        .andWhere('l.createdAt >= :start', { start: this.startOfDay(0) })
        .getRawOne();
      usedToday = Number(todayRaw?.n || 0);
    }

    return {
      days,
      since,
      totals: {
        calls: Number(totalsRaw?.calls || 0),
        promptTokens: Number(totalsRaw?.promptTokens || 0),
        completionTokens: Number(totalsRaw?.completionTokens || 0),
        totalTokens: Number(totalsRaw?.totalTokens || 0),
        cost: Number(totalsRaw?.cost || 0),
        avgLatency: Math.round(Number(totalsRaw?.avgLatency || 0)),
      },
      byDay: byDay.map((r) => ({
        date: r.date,
        calls: Number(r.calls),
        totalTokens: Number(r.totalTokens),
        cost: Number(r.cost),
      })),
      byModel: byModel.map((r) => ({
        modelKey: r.modelKey,
        calls: Number(r.calls),
        promptTokens: Number(r.promptTokens),
        completionTokens: Number(r.completionTokens),
        totalTokens: Number(r.totalTokens),
        cost: Number(r.cost),
      })),
      byScene: byScene.map((r) => ({
        scene: r.scene,
        calls: Number(r.calls),
        totalTokens: Number(r.totalTokens),
        cost: Number(r.cost),
      })),
      quota: { dailyTokens: quota, usedToday, exceeded: quota > 0 && usedToday >= quota },
    };
  }

  /** 调用明细（分页） */
  async list(query: UsageQueryDto) {
    const qb = this.logs.createQueryBuilder('l');
    const days = Number(query.days || 30);
    qb.where('l.createdAt >= :since', { since: this.startOfDay(days - 1) });
    if (query.teamId) qb.andWhere('l.teamId = :teamId', { teamId: Number(query.teamId) });
    if (query.modelKey) qb.andWhere('l.modelKey = :modelKey', { modelKey: query.modelKey });
    if (query.scene) qb.andWhere('l.scene = :scene', { scene: query.scene });

    const { skip, take } = toSkipTake(query);
    const [rows, total] = await qb.orderBy('l.id', 'DESC').skip(skip).take(take).getManyAndCount();
    return toPageResult(
      rows.map((r) => ({
        id: r.id,
        teamId: r.teamId,
        modelKey: r.modelKey,
        scene: r.scene,
        promptTokens: r.promptTokens,
        completionTokens: r.completionTokens,
        totalTokens: r.totalTokens,
        latencyMs: r.latencyMs,
        cost: Number(r.cost || 0),
        success: r.success,
        createdBy: r.createdBy,
        createdAt: r.createdAt,
      })),
      total,
      query,
    );
  }

  /* ==================== 内部 ==================== */

  private async priceOf(modelKey: string): Promise<{ input: number; output: number }> {
    const hit = this.priceCache.get(modelKey);
    if (hit && Date.now() - hit.at < PRICE_TTL_MS) return { input: hit.input, output: hit.output };
    const model = await this.models.findOne({ where: { modelKey } });
    const price = {
      input: Number(model?.inputPrice || 0),
      output: Number(model?.outputPrice || 0),
    };
    this.priceCache.set(modelKey, { ...price, at: Date.now() });
    return price;
  }

  /**
   * 调用前预算校验：硬熔断开启且本月成本已达预算时，直接拒绝新调用。
   * 由 AiService 在真正发请求前调用，避免「先花钱再告警」。
   */
  async assertBudget(teamId?: number): Promise<void> {
    if (!teamId) return;
    const { monthlyCost, hardStop } = await this.settings.getAiQuota(teamId);
    if (!hardStop || !monthlyCost) return;
    const used = await this.costThisMonth(teamId);
    if (used >= monthlyCost) {
      throw new ForbiddenException(
        `团队本月 AI 成本预算已用尽（已用 ¥${used.toFixed(2)} / 预算 ¥${monthlyCost}），已按「超额熔断」拦截新调用`,
      );
    }
  }

  /** 预算状态：月度成本预算 / 已用 / 剩余 / 是否熔断，供用量页展示 */
  async budgetStatus(teamId?: number) {
    const quota = await this.settings.getAiQuota(teamId);
    const used = teamId ? await this.costThisMonth(teamId) : 0;
    const month = new Date();
    month.setDate(1);
    month.setHours(0, 0, 0, 0);
    return {
      month: `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`,
      dailyTokens: quota.dailyTokens,
      monthlyCost: quota.monthlyCost,
      hardStop: quota.hardStop,
      used: Number(used.toFixed(4)),
      remaining: Math.max(0, Number((quota.monthlyCost - used).toFixed(4))),
      exceeded: quota.monthlyCost > 0 && used >= quota.monthlyCost,
    };
  }

  /** 月度成本告警：每团队每月最多一条 */
  private async enforceMonthlyCost(teamId: number): Promise<void> {
    const { monthlyCost } = await this.settings.getAiQuota(teamId);
    if (!monthlyCost) return;
    const used = await this.costThisMonth(teamId);
    if (used < monthlyCost) return;
    const month = new Date();
    const key = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`;
    void this.notifications.push({
      level: 'warning',
      category: 'system',
      title: 'AI 月度成本已达预算',
      text: `团队 #${teamId} 本月 AI 成本 ¥${used.toFixed(2)}，已达月度预算 ¥${monthlyCost}，请关注用量或调整预算。`,
      linkPath: '/ai/usage',
      source: 'ai.budget',
      teamId,
      dedupeKey: `ai.budget:${teamId}:${key}`,
    });
  }

  /** 本月累计成本（元） */
  private async costThisMonth(teamId: number): Promise<number> {
    const start = new Date();
    start.setDate(1);
    start.setHours(0, 0, 0, 0);
    const raw = await this.logs
      .createQueryBuilder('l')
      .select('COALESCE(SUM(l.cost), 0)', 'c')
      .where('l.teamId = :teamId', { teamId })
      .andWhere('l.createdAt >= :start', { start })
      .getRawOne();
    return Number(raw?.c || 0);
  }

  /** 日配额告警：每团队每天最多一条，不阻断调用 */
  private async enforceQuota(teamId: number): Promise<void> {
    const { dailyTokens: quota } = await this.settings.getAiQuota(teamId);
    if (!quota) return;
    const start = this.startOfDay(0);
    const raw = await this.logs
      .createQueryBuilder('l')
      .select('COALESCE(SUM(l.totalTokens), 0)', 'n')
      .where('l.teamId = :teamId', { teamId })
      .andWhere('l.createdAt >= :start', { start })
      .getRawOne();
    const used = Number(raw?.n || 0);
    if (used < quota) return;

    const date = start.toISOString().slice(0, 10);
    void this.notifications.push({
      level: 'warning',
      category: 'system',
      title: 'AI 日用量已达配额',
      text: `团队 #${teamId} 今日 AI 用量 ${used.toLocaleString()} tokens，已达日配额 ${quota.toLocaleString()}，请关注成本或调整配额。`,
      linkPath: '/ai/usage',
      source: 'ai.quota',
      teamId,
      dedupeKey: `ai.quota:${teamId}:${date}`,
    });
  }

  /** 取 N 天前的 0 点（days=0 表示今天 0 点） */
  private startOfDay(days: number): Date {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - days);
    return d;
  }
}
