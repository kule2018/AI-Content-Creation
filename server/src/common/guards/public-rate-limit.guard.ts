import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';

/**
 * 公开端点限流（无 JWT 的接口防刷）。
 *
 * 现状：公开留资表单提交 / 公开表单读取完全没有限流，可被脚本无限刷。
 * 这里用进程内滑动窗口做最小可用防护；多实例部署时应替换为 Redis 计数
 * （可复用 `FrequencyCounterService` 的 Redis/内存双驱动思路）。
 *
 * 维度：IP + 方法 + 路由 + 表单 key（路由参数），默认每分钟 20 次。
 */
@Injectable()
export class PublicRateLimitGuard implements CanActivate {
  private readonly logger = new Logger(PublicRateLimitGuard.name);
  private readonly buckets = new Map<string, { count: number; resetAt: number }>();
  private readonly windowMs = 60_000;
  private readonly limit = 20;
  /** 防止 Map 无限增长：超过阈值时清理过期桶 */
  private readonly maxBuckets = 10_000;

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest();
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const route = req.route?.path || req.originalUrl || '';
    const formKey = req.params?.formKey || '';
    const key = `${ip}:${req.method}:${route}:${formKey}`;
    const now = Date.now();

    if (this.buckets.size > this.maxBuckets) this.cleanup(now);

    const bucket = this.buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + this.windowMs });
      return true;
    }
    if (bucket.count >= this.limit) {
      this.logger.warn(`公开端点触发限流：${key}`);
      throw new HttpException('请求过于频繁，请稍后再试', HttpStatus.TOO_MANY_REQUESTS);
    }
    bucket.count += 1;
    return true;
  }

  private cleanup(now: number): void {
    for (const [k, v] of this.buckets) {
      if (v.resetAt <= now) this.buckets.delete(k);
    }
  }
}
