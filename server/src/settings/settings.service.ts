import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SystemConfig } from '../compliance/entities/system-config.entity';

/** 素材冷存储与版本清理策略 */
export interface StoragePolicy {
  /** 超过 N 天未被访问的素材自动转冷存储 */
  coldStorageAfterDays: number;
  /** 单个素材保留的版本数上限，超过则清理最旧版本 */
  keepVersions: number;
  /** 回收站内容超过 N 天自动彻底删除（含对象存储历史版本） */
  autoCleanupDays: number;
  /** 是否对冷存储素材自动转码压缩以降本 */
  compressEnabled: boolean;
  /** 冷存储目标桶（演示值） */
  coldStorageBucket: string;
}

const DEFAULT_POLICY: StoragePolicy = {
  coldStorageAfterDays: 90,
  keepVersions: 5,
  autoCleanupDays: 30,
  compressEnabled: true,
  coldStorageBucket: 'oss-cold://matrix-media',
};

/**
 * 系统设置服务：当前承载「素材冷存储 / 版本清理策略」。
 * 复用 system_config 键值表，与合规开关同源存储，避免为单一策略单独建表。
 */
@Injectable()
export class SettingsService {
  constructor(@InjectRepository(SystemConfig) private readonly repo: Repository<SystemConfig>) {}

  async getStoragePolicy(): Promise<StoragePolicy> {
    const row = await this.repo.findOne({ where: { key: 'storagePolicy' } });
    if (!row) return DEFAULT_POLICY;
    try {
      return { ...DEFAULT_POLICY, ...JSON.parse(row.value) };
    } catch {
      return DEFAULT_POLICY;
    }
  }

  async setStoragePolicy(dto: Partial<StoragePolicy>): Promise<StoragePolicy> {
    const current = await this.getStoragePolicy();
    const next: StoragePolicy = { ...current, ...dto };
    const raw = JSON.stringify(next);
    const row = await this.repo.findOne({ where: { key: 'storagePolicy' } });
    if (row) {
      row.value = raw;
      await this.repo.save(row); // 之前漏了这一步：第二次保存起静默失效
    } else {
      await this.repo.save(
        this.repo.create({ key: 'storagePolicy', value: raw, description: '素材冷存储与版本清理策略' }),
      );
    }
    return next;
  }

  /** 记录冷存储策略最近一次执行时间与结果报告（供前端展示「上次运行」） */
  async getStoragePolicyRun(): Promise<{ lastRunAt?: string; report?: any } | null> {
    const row = await this.repo.findOne({ where: { key: 'storagePolicyRun' } });
    if (!row) return null;
    try {
      return JSON.parse(row.value);
    } catch {
      return null;
    }
  }

  async recordStorageRun(report: any): Promise<void> {
    const raw = JSON.stringify({ lastRunAt: new Date().toISOString(), report });
    const row = await this.repo.findOne({ where: { key: 'storagePolicyRun' } });
    if (row) {
      row.value = raw;
      await this.repo.save(row);
    } else {
      await this.repo.save(this.repo.create({ key: 'storagePolicyRun', value: raw }));
    }
  }

  /**
   * AI 配额与预算（全局默认 + 可选团队覆盖），存 system_config 键 aiQuota。
   *  - dailyTokens：日 token 配额（软告警，不阻断）；
   *  - monthlyCost：月度成本预算（元），hardStop=true 时超额直接熔断新调用；
   *  - hardStop：超额熔断开关。
   */
  async getAiQuota(
    teamId?: number,
  ): Promise<{ dailyTokens: number; monthlyCost: number; hardStop: boolean; teamId?: number }> {
    const row = await this.repo.findOne({ where: { key: 'aiQuota' } });
    const cfg = row ? this.safeParse(row.value) : {};
    const globalDaily = Number(process.env.AI_DAILY_TOKEN_QUOTA || 0);
    const globalMonthly = Number(cfg.monthlyCost ?? process.env.AI_MONTHLY_COST_BUDGET ?? 0);
    const hardStop = !!cfg.hardStop;
    if (teamId && cfg.perTeam && cfg.perTeam[teamId] != null) {
      const teamMonthly =
        cfg.perTeamMonthly && cfg.perTeamMonthly[teamId] != null ? Number(cfg.perTeamMonthly[teamId]) : globalMonthly;
      return { dailyTokens: Number(cfg.perTeam[teamId]), monthlyCost: teamMonthly, hardStop, teamId };
    }
    return {
      dailyTokens: cfg.dailyTokens != null ? Number(cfg.dailyTokens) : globalDaily,
      monthlyCost: globalMonthly,
      hardStop,
    };
  }

  async setAiQuota(dto: {
    dailyTokens?: number;
    monthlyCost?: number;
    hardStop?: boolean;
    perTeam?: Record<number, number>;
    perTeamMonthly?: Record<number, number>;
  }): Promise<any> {
    const current = await this.getAiQuota();
    const next: any = {
      dailyTokens: dto.dailyTokens != null ? dto.dailyTokens : current.dailyTokens,
      monthlyCost: dto.monthlyCost != null ? dto.monthlyCost : current.monthlyCost,
      hardStop: dto.hardStop != null ? dto.hardStop : current.hardStop,
      perTeam: dto.perTeam ?? {},
      perTeamMonthly: dto.perTeamMonthly ?? {},
    };
    const row = await this.repo.findOne({ where: { key: 'aiQuota' } });
    if (row) {
      row.value = JSON.stringify(next);
      await this.repo.save(row);
    } else {
      await this.repo.save(
        this.repo.create({ key: 'aiQuota', value: JSON.stringify(next), description: 'AI 日 token 配额' }),
      );
    }
    return next;
  }

  private safeParse(v: string | null | undefined): any {
    if (!v) return {};
    try {
      return JSON.parse(v);
    } catch {
      return {};
    }
  }
}
