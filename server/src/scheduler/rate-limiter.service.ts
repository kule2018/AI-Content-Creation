import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RatePolicyService } from './rate-policy.service';

export interface RateLimitResult {
  allowed: boolean;
  /** 当前窗口剩余配额 */
  remaining: number;
  /** 建议重试等待毫秒（被限流时 > 0） */
  retryAfterMs: number;
  /** 当前窗口已用 */
  used: number;
  limit: number;
}

/**
 * 平台速率限制器（精细化）。
 *  - 配额来源：RatePolicyService（账号级 > 平台级 > 内置默认），可在「平台限流」页在线调整；
 *  - 计数：有 Redis 用 Redis（多 Worker 共享同一窗口），否则进程内计数；
 *  - 超限不判失败：返回 retryAfterMs 让队列重新排队，避免批量失败。
 */
@Injectable()
export class RateLimiterService implements OnApplicationShutdown {
  private readonly logger = new Logger(RateLimiterService.name);
  private readonly memory = new Map<string, { count: number; resetAt: number }>();
  private lastSweep = 0;
  private redis: any = null;

  constructor(config: ConfigService, private readonly policy: RatePolicyService) {
    if ((config.get<string>('REDIS_ENABLED') || 'false') === 'true') {
      try {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const IORedis = require('ioredis');
        this.redis = new IORedis({
          host: config.get<string>('REDIS_HOST') || '127.0.0.1',
          port: Number(config.get<string>('REDIS_PORT') || 6379),
          password: config.get<string>('REDIS_PASSWORD') || undefined,
          maxRetriesPerRequest: null,
          lazyConnect: true,
        });
      } catch {
        this.logger.warn('未安装 ioredis，限流器退化为进程内计数');
      }
    }
  }

  /** 解析配额（账号级 > 平台级 > 默认） */
  quotaOf(platform: string, accountId?: number): Promise<number> {
    return this.policy.resolve(platform, accountId);
  }

  /**
   * 检查并占用一次配额。
   * @param platform 平台
   * @param accountId 账号（限流按「平台 + 账号」统计，避免一个号刷爆全平台配额）
   */
  async checkAndConsume(platform: string, accountId?: number): Promise<RateLimitResult> {
    this.sweepMemory(Date.now());
    const limit = await this.quotaOf(platform, accountId);
    const key = `rl:${platform}:${accountId ?? 'global'}:${Math.floor(Date.now() / 60_000)}`;
    const ttlMs = 60_000;

    if (this.redis) {
      try {
        const used = await this.redis.incr(key);
        if (used === 1) await this.redis.pexpire(key, ttlMs);
        return this.result(used, limit);
      } catch (err) {
        this.logger.warn(`Redis 限流失败，退化内存计数：${(err as Error).message}`);
      }
    }

    const now = Date.now();
    const hit = this.memory.get(key);
    if (!hit || hit.resetAt <= now) {
      this.memory.set(key, { count: 1, resetAt: now + ttlMs });
      return this.result(1, limit);
    }
    hit.count += 1;
    return this.result(hit.count, limit);
  }

  /** 当前窗口用量（只查询不占用） */
  async usage(platform: string, accountId?: number): Promise<{ used: number; limit: number; remaining: number }> {
    const limit = await this.quotaOf(platform, accountId);
    const key = `rl:${platform}:${accountId ?? 'global'}:${Math.floor(Date.now() / 60_000)}`;
    let used = 0;
    if (this.redis) {
      try {
        used = Number((await this.redis.get(key)) || 0);
      } catch {
        used = 0;
      }
    } else {
      const hit = this.memory.get(key);
      used = hit && hit.resetAt > Date.now() ? hit.count : 0;
    }
    return { used, limit, remaining: Math.max(0, limit - used) };
  }

  /**
   * 清理过期的内存计数。
   * key 里带分钟时间戳，不清理的话 Map 只增不删，长跑进程会持续涨内存。
   */
  private sweepMemory(now: number): void {
    if (this.memory.size < 64 || now - this.lastSweep < 60_000) return;
    for (const [key, value] of this.memory) {
      if (value.resetAt <= now) this.memory.delete(key);
    }
    this.lastSweep = now;
  }

  /**
   * 优雅退出时关闭 Redis 连接。
   * ioredis 会维持长连接句柄：不主动关闭时 app.close() 之后进程仍不退出，
   * Docker / systemd 只能等到超时强杀，正在执行的任务因此被打断。
   */
  async onApplicationShutdown(): Promise<void> {
    const redis = this.redis;
    this.redis = null;
    if (!redis) return;
    try {
      // lazyConnect 且从未连上时 quit() 会一直等待，直接断开更安全
      if (redis.status === 'ready') await redis.quit();
      else redis.disconnect();
    } catch {
      try {
        redis.disconnect();
      } catch {
        /* 已断开，忽略 */
      }
    }
  }

  private result(used: number, limit: number): RateLimitResult {
    const allowed = used <= limit;
    return {
      allowed,
      used,
      limit,
      remaining: Math.max(0, limit - used),
      // 被限流时等到下一分钟窗口
      retryAfterMs: allowed ? 0 : 60_000 - (Date.now() % 60_000) + 1000,
    };
  }
}
