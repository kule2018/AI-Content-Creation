import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ComplianceRule } from './entities/compliance-rule.entity';

export const DEFAULT_RULES: { key: string; name: string; threshold: number; unit: string; description: string }[] = [
  { key: 'publishFailureRate', name: '发布失败率阈值', threshold: 30, unit: 'percent', description: '近 24h 失败率超过该值触发告警与限流降速' },
  { key: 'rateLimitTriggerPct', name: '限流触发率阈值', threshold: 20, unit: 'percent', description: '触发限流的任务占比超过该值触发告警' },
  { key: 'loginExpiryWarnDays', name: '登录态到期预警天数', threshold: 7, unit: 'days', description: '登录态剩余天数低于该值标记为到期预警' },
  { key: 'dailyCommentCap', name: '单账号日评论上限', threshold: 50, unit: 'count', description: '超过后评论回复任务排队到次日' },
  { key: 'dailyDmCap', name: '单账号日私信上限', threshold: 100, unit: 'count', description: '超过后私信任务排队到次日' },
];

/** 风控阈值配置：运营可在线调整，不提供绕过开关 */
@Injectable()
export class ComplianceRuleService {
  constructor(@InjectRepository(ComplianceRule) private readonly repo: Repository<ComplianceRule>) {}

  async list(): Promise<ComplianceRule[]> {
    const rows = await this.repo.find({ order: { id: 'ASC' } });
    if (!rows.length) return this.seed();
    return rows;
  }

  /** 首次使用时写入默认值 */
  async seed(): Promise<ComplianceRule[]> {
    const saved = await this.repo.save(DEFAULT_RULES.map((d) => this.repo.create(d)));
    return saved;
  }

  async create(dto: Partial<ComplianceRule>): Promise<ComplianceRule> {
    const row = this.repo.create({
      key: dto.key!,
      name: dto.name!,
      threshold: dto.threshold ?? 0,
      unit: dto.unit || 'percent',
      enabled: dto.enabled ?? true,
      description: dto.description ?? null,
    });
    return this.repo.save(row);
  }

  async update(id: number, dto: Partial<ComplianceRule>): Promise<ComplianceRule | null> {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) return null;
    if (dto.threshold !== undefined) row.threshold = dto.threshold;
    if (dto.enabled !== undefined) row.enabled = dto.enabled;
    if (dto.description !== undefined) row.description = dto.description;
    if (dto.name !== undefined) row.name = dto.name;
    return this.repo.save(row);
  }

  async remove(id: number): Promise<{ id: number }> {
    await this.repo.delete(id);
    return { id };
  }

  /** 读取单个阈值（带默认值兜底） */
  async resolve(key: string): Promise<number> {
    const row = await this.repo.findOne({ where: { key, enabled: true } });
    if (row) return row.threshold;
    const def = DEFAULT_RULES.find((d) => d.key === key);
    return def ? def.threshold : 0;
  }
}
