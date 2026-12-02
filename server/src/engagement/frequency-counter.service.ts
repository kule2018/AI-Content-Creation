import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface FrequencyDecision {
  allowed: boolean;
  used: number;
  limit: number;
  retryAfterMs: number;
}

/**
 * 触达配额计数器（强一致版本）。
 *
 * 线上多实例部署时，进程内 Map 各算各的，日评论 / 日私信 / 小时触达上限会被放大 N 倍，
 * 属于合规事故。这里与发布限流器共用同一套 Redis 语义：
 *  - REDIS_ENABLED=true：INCR + PEXPIRE 放在一段 Lua 里原子执行，超限自动 DECR 回滚计数；
 *  - Redis 不可用：明确告警并退化进程内计数（保守拒绝，不静默放行）；
 *  - key 由业务侧按「账号 + 自然日 / 自然小时 + 类型」生成，TTL 取到桶结束的剩余毫秒。
 */
@Injectable()
export class FrequencyCounterService implements OnApplicationShutdown {
  private readonly logger = new Logger(FrequencyCounterService.name);
  private readonly memory = new Map<string, { count: number; resetAt: number }>();
  private redis: any = null;
  /** 最近一次实际生效的驱动，供频率状态接口展示，避免「配了 Redis 但其实在内存计数」不被发现 */
  private activeDriver: 'redis' | 'memory' = 'memory';
  private warnedAt = 0;

  private static readonly CONSUME_LUA = `
local limit = tonumber(ARGV[1])
local used = redis.call('INCR', KEYS[1])
if redis.call('PTTL', KEYS[1]) < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[2])
end
if used > limit then
  redis.call('DECR', KEYS[1])
  return {limit, 0}
end
return {used, 1}
`;

  constructor(config: ConfigService) {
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
        this.activeDriver = 'redis';
      } catch {
        this.logger.warn('未安装 ioredis，触达配额退化为进程内计数（多实例下不构成强一致）');
      }
    }
  }

  get driver(): 'redis' | 'memory' {
    return this.activeDriver;
  }

  /** 只读用量，用于「话术与规则」页展示，不占用配额 */
  async usage(key: string): Promise<number> {
    if (this.redis) {
      try {
        return Number((await this.redis.get(key)) || 0);
      } catch (err) {
        this.warnDegraded(err);
      }
    }
    const hit = this.memory.get(key);
    return hit && hit.resetAt > Date.now() ? hit.count : 0;
  }

  /** 原子检查并占用一次配额；超限时回滚计数，不占用名额 */
  async consume(key: string, limit: number, ttlMs: number): Promise<FrequencyDecision> {
    const safeLimit = Math.max(0, Math.floor(limit));
    const safeTtl = Math.max(1000, Math.floor(ttlMs));

    if (this.redis) {
      try {
        const res: any = await this.redis.eval(
          FrequencyCounterService.CONSUME_LUA,
          1,
          key,
          String(safeLimit),
          String(safeTtl),
        );
        const used = Number(res?.[0] ?? 0);
        const allowed = Number(res?.[1] ?? 0) === 1;
        this.activeDriver = 'redis';
        return { allowed, used, limit: safeLimit, retryAfterMs: allowed ? 0 : safeTtl };
      } catch (err) {
        this.warnDegraded(err);
      }
    }

    // 内存降级：同样保证「超限不占用」，并记录实际驱动
    this.activeDriver = 'memory';
    this.sweep(Date.now());
    const hit = this.memory.get(key);
    const current = hit && hit.resetAt > Date.now() ? hit.count : 0;
    if (current >= safeLimit) {
      return { allowed: false, used: current, limit: safeLimit, retryAfterMs: safeTtl };
    }
    this.memory.set(key, { count: current + 1, resetAt: Date.now() + safeTtl });
    return { allowed: true, used: current + 1, limit: safeLimit, retryAfterMs: 0 };
  }

  private warnDegraded(err: unknown): void {
    this.activeDriver = 'memory';
    const now = Date.now();
    // 同一分钟内只告警一次，避免 Redis 故障时刷屏
    if (now - this.warnedAt < 60_000) return;
    this.warnedAt = now;
    this.logger.warn(
      `Redis 触达配额不可用，已退化进程内计数（多实例部署会放大触达上限）：${(err as Error)?.message || err}`,
    );
  }

  private sweep(now: number): void {
    if (this.memory.size < 128) return;
    for (const [key, value] of this.memory) {
      if (value.resetAt <= now) this.memory.delete(key);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    const redis = this.redis;
    this.redis = null;
    if (!redis) return;
    try {
      if (redis.status === 'ready') await redis.quit();
      else redis.disconnect();
    } catch {
      try {
        redis.disconnect();
      } catch {
        /* 已断开 */
      }
    }
  }
}
