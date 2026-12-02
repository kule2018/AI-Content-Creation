import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RateLimitPolicy } from './entities/rate-limit-policy.entity';

/** 默认配额（无策略时的兜底值） */
export const DEFAULT_QUOTA: Record<string, number> = {
  douyin: 10,
  xiaohongshu: 8,
  bilibili: 6,
  kuaishou: 8,
  wechat: 5,
  weibo: 10,
  other: 10,
};

/**
 * 限流策略服务：平台级 / 账号级配额的 CRUD 与解析。
 * 解析结果带 60s 缓存，避免每次发布都查库。
 */
@Injectable()
export class RatePolicyService {
  /** 缓存：key → { limit, expireAt } */
  private cache = new Map<string, { limit: number; expireAt: number }>();

  constructor(@InjectRepository(RateLimitPolicy) private readonly repo: Repository<RateLimitPolicy>) {}

  async list() {
    return this.repo.find({ order: { platform: 'ASC', id: 'ASC' } });
  }

  async create(dto: Partial<RateLimitPolicy>) {
    const row = this.repo.create({
      platform: dto.platform!,
      accountId: dto.accountId ?? null,
      scope: dto.accountId ? 'account' : dto.scope || 'platform',
      limitPerMinute: dto.limitPerMinute ?? DEFAULT_QUOTA[dto.platform!] ?? 10,
      enabled: dto.enabled ?? true,
      remark: dto.remark ?? null,
    });
    const saved = await this.repo.save(row);
    this.cache.clear();
    return saved;
  }

  async update(id: number, dto: Partial<RateLimitPolicy>) {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) return null;
    if (dto.limitPerMinute !== undefined) row.limitPerMinute = dto.limitPerMinute;
    if (dto.enabled !== undefined) row.enabled = dto.enabled;
    if (dto.remark !== undefined) row.remark = dto.remark;
    const saved = await this.repo.save(row);
    this.cache.clear();
    return saved;
  }

  async remove(id: number) {
    await this.repo.delete(id);
    this.cache.clear();
    return { id };
  }

  /**
   * 解析某平台账号的每分钟配额：账号级 > 平台级 > 默认。
   * @param platform 平台
   * @param accountId 账号（可空）
   */
  async resolve(platform: string, accountId?: number): Promise<number> {
    const key = `${platform}:${accountId ?? 'global'}`;
    const hit = this.cache.get(key);
    if (hit && hit.expireAt > Date.now()) return hit.limit;

    let limit = DEFAULT_QUOTA[platform] ?? 10;
    if (accountId) {
      const acc = await this.repo.findOne({ where: { platform, accountId, enabled: true } });
      if (acc) limit = acc.limitPerMinute;
      else {
        const pf = await this.repo.findOne({ where: { platform, scope: 'platform', enabled: true } });
        if (pf) limit = pf.limitPerMinute;
      }
    } else {
      const pf = await this.repo.findOne({ where: { platform, scope: 'platform', enabled: true } });
      if (pf) limit = pf.limitPerMinute;
    }

    this.cache.set(key, { limit, expireAt: Date.now() + 60_000 });
    return limit;
  }

  /** 清空缓存（策略变更后调用） */
  clearCache(): void {
    this.cache.clear();
  }
}
