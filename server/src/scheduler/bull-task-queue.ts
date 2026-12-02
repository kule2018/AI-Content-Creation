import { Logger } from '@nestjs/common';
import { Queue } from 'bullmq';
import { QUEUE_GENERATION, QUEUE_PUBLISH } from './task-queue';
import type { PublishJobData, QueueStats, TaskQueue } from './task-queue';

/** BullMQ + Redis 实现：延迟执行、指数退避重试、任务持久化 */
export class BullTaskQueue implements TaskQueue {
  readonly driver = 'redis' as const;
  private readonly logger = new Logger(BullTaskQueue.name);
  private readonly queues = new Map<string, Queue>();

  constructor(private readonly connection: Record<string, any>) {}

  private queueOf(name: string): Queue {
    if (!this.queues.has(name)) {
      this.queues.set(
        name,
        new Queue(name, {
          connection: this.connection,
          defaultJobOptions: {
            attempts: 5,
            // 指数退避：5s → 15s → 45s → 135s
            backoff: { type: 'exponential', delay: 5000 },
            removeOnComplete: { count: 500 },
            removeOnFail: { count: 1000 },
          },
        }),
      );
    }
    return this.queues.get(name)!;
  }

  async enqueue(name: string, data: PublishJobData, opts: { delayMs?: number; jobId?: string }): Promise<string> {
    const job = await this.queueOf(name).add(name, data, {
      delay: opts.delayMs && opts.delayMs > 0 ? opts.delayMs : undefined,
      jobId: opts.jobId,
    });
    return String(job.id);
  }

  async remove(jobId: string): Promise<void> {
    // 重启后 queues 可能还是空的，只遍历已实例化的队列会漏删旧 job
    // （改期/取消看起来成功，实际旧任务仍在原时间触发）。这里确保两个业务队列都已创建。
    const names = new Set<string>([...this.queues.keys(), QUEUE_PUBLISH, QUEUE_GENERATION]);
    for (const name of names) {
      const job = await this.queueOf(name).getJob(jobId);
      if (job) {
        await job.remove();
        return;
      }
    }
  }

  async stats(): Promise<QueueStats> {
    // 发布与生成两个队列都纳入总览，避免监控页只看到 publish、以为生成队列没在跑
    const [publish, generation] = await Promise.all([
      this.queueOf(QUEUE_PUBLISH).getJobCounts('waiting', 'active', 'delayed', 'failed', 'completed'),
      this.queueOf(QUEUE_GENERATION).getJobCounts('waiting', 'active', 'delayed', 'failed', 'completed'),
    ]);
    const pick = (k: keyof typeof publish) =>
      (publish[k] || 0) + (generation[k] || 0);
    return {
      driver: 'redis',
      waiting: pick('waiting'),
      active: pick('active'),
      delayed: pick('delayed'),
      failed: pick('failed'),
      completed: pick('completed'),
    };
  }

  async close(): Promise<void> {
    for (const q of this.queues.values()) {
      try {
        await q.close();
      } catch (err) {
        this.logger.warn(`队列关闭异常：${(err as Error).message}`);
      }
    }
    this.queues.clear();
  }
}
