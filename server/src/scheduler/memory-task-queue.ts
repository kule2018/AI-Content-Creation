import { Logger } from '@nestjs/common';
import type { PublishJobData, QueueStats, TaskQueue } from './task-queue';

/**
 * 进程内定时队列（无 Redis 时的降级实现）。
 * 语义与 BullMQ 对齐：支持延迟执行与指数退避重试，
 * 任务只存在于内存 —— 仅用于开发 / 演示，生产请用 Redis 驱动。
 */
export class MemoryTaskQueue implements TaskQueue {
  readonly driver = 'memory' as const;
  private readonly logger = new Logger(MemoryTaskQueue.name);

  private readonly timers = new Map<string, NodeJS.Timeout>();
  /** 处于延迟等待中的 jobId，用于 remove 时正确回减 delayed */
  private readonly delayedIds = new Set<string>();
  /** 等待执行（含退避重试等待）的任务数，与 delayed 分开口径 */
  private waiting = 0;
  private delayed = 0;
  private completed = 0;
  private failed = 0;
  private active = 0;

  /** 按队列名注册的执行器（PublishModule / ContentModule 各自注册） */
  private handlers = new Map<string, (data: PublishJobData) => Promise<any>>();
  /** 兜底执行器（未注册队列名时使用） */
  private handler?: (data: PublishJobData) => Promise<any>;

  registerHandler(name: string, handler: (data: PublishJobData) => Promise<any>): void {
    this.handlers.set(name, handler);
  }

  setHandler(handler: (data: PublishJobData) => Promise<any>): void {
    this.handler = handler;
  }

  async enqueue(name: string, data: PublishJobData, opts: { delayMs?: number; jobId?: string }): Promise<string> {
    const jobId = opts.jobId || `mem-${data.taskId}-${Date.now()}`;
    const delay = Math.max(0, opts.delayMs || 0);
    // 延迟任务只计入 delayed，立即执行的任务才计入 waiting：
    // 两者都算进 waiting 会让监控页出现「等待 10 条 + 延迟 10 条」的重复计数。
    if (delay > 0) {
      this.delayed += 1;
      this.delayedIds.add(jobId);
    } else {
      this.waiting += 1;
    }

    const timer = setTimeout(() => {
      this.timers.delete(jobId);
      if (this.delayedIds.delete(jobId)) this.delayed = Math.max(0, this.delayed - 1);
      else this.waiting = Math.max(0, this.waiting - 1);
      void this.run(jobId, name, data);
    }, delay);
    this.timers.set(jobId, timer);
    return jobId;
  }

  private async run(jobId: string, name: string, data: PublishJobData): Promise<void> {
    const handler = this.handlers.get(name) || this.handler;
    if (!handler) {
      // 静默 return 会让任务凭空消失、监控上还显示已完成，必须留痕
      this.failed += 1;
      this.logger.warn(`内存队列 ${name} 未注册执行器，任务 ${data.taskId} 无法执行`);
      return;
    }
    this.active += 1;
    try {
      await handler(data);
      this.completed += 1;
    } catch {
      this.failed += 1;
      // 退避重试：5s * 2^(attempt-1)，最多 4 次
      const attempt = (data.attempt || 0) + 1;
      if (attempt <= 4) {
        const backoff = 5000 * 2 ** (attempt - 1);
        const key = `${jobId}-retry-${attempt}`;
        this.waiting += 1;
        const timer = setTimeout(() => {
          this.timers.delete(key);
          this.waiting = Math.max(0, this.waiting - 1);
          void this.run(jobId, name, { ...data, attempt });
        }, backoff);
        this.timers.set(key, timer);
      }
    } finally {
      this.active = Math.max(0, this.active - 1);
    }
  }

  async remove(jobId: string): Promise<void> {
    const keys = [...this.timers.keys()].filter((k) => k === jobId || k.startsWith(`${jobId}-retry-`));
    if (this.delayedIds.delete(jobId)) this.delayed = Math.max(0, this.delayed - 1);
    else if (keys.length) this.waiting = Math.max(0, this.waiting - 1);
    for (const key of keys) {
      const timer = this.timers.get(key);
      if (timer) clearTimeout(timer);
      this.timers.delete(key);
    }
  }

  async stats(): Promise<QueueStats> {
    return {
      driver: 'memory',
      waiting: this.waiting,
      active: this.active,
      delayed: this.delayed,
      failed: this.failed,
      completed: this.completed,
    };
  }

  async close(): Promise<void> {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
    this.delayedIds.clear();
    this.waiting = 0;
    this.delayed = 0;
  }
}
