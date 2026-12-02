import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';
import { PublishTask } from '../publish/entities/publish-task.entity';
import { GenerationTask } from '../content/entities/generation-task.entity';
import { QUEUE_GENERATION, QUEUE_PUBLISH, TASK_QUEUE, type TaskQueue } from '../scheduler/task-queue';

/**
 * 卡死任务清扫器。
 *
 * 为什么必须有：任务执行到一半进程被重启 / 网络悬挂 / 队列 job 丢失时，
 * 数据库里的状态会永久停在 active / running——前端看到的一直是「执行中」，
 * 而队列里其实已经没有任何东西在推进它，重试接口也会因为状态判断直接空转返回。
 *
 * 处理策略：
 *  - 发布任务：active 超时 → 重试次数未用尽则重新入队，用尽则转 manual（人工介入，不静默丢弃）；
 *  - 生成任务：running 超时 → 直接标记 failed 并写明原因（让用户能重提），
 *    queued 但队列里已无 job 的才重新入队一次。
 */
@Injectable()
export class StaleTaskService {
  private readonly logger = new Logger(StaleTaskService.name);

  constructor(
    @InjectRepository(PublishTask) private readonly publish: Repository<PublishTask>,
    @InjectRepository(GenerationTask) private readonly gen: Repository<GenerationTask>,
    @Inject(TASK_QUEUE) private readonly queue: TaskQueue,
  ) {}

  /** 单轮清扫，返回处理条数（供定时任务日志与运维排查） */
  async sweep(): Promise<{ publish: number; generation: number }> {
    const publishMinutes = Math.max(1, Number(process.env.STALE_PUBLISH_MINUTES || 15));
    const genMinutes = Math.max(1, Number(process.env.STALE_GENERATION_MINUTES || 30));
    const publishBefore = new Date(Date.now() - publishMinutes * 60_000);
    const genBefore = new Date(Date.now() - genMinutes * 60_000);

    let publishFixed = 0;
    const stuckPublish = await this.publish.find({
      where: { status: 'active', updatedAt: LessThan(publishBefore) },
      take: 100,
      order: { updatedAt: 'ASC' },
    });
    for (const task of stuckPublish) {
      const used = task.retryCount ?? 0;
      const max = task.maxRetry ?? 5;
      if (used >= max) {
        task.status = 'manual';
        task.errorCode = 'STALE_EXHAUSTED';
        task.errorMessage = `执行超过 ${publishMinutes} 分钟未结束且重试已用尽（${used}/${max}），转人工处理`;
      } else {
        task.retryCount = used + 1;
        task.status = 'queued';
        task.errorMessage = `执行超时（>${publishMinutes} 分钟无进展），已自动重新入队（第 ${task.retryCount} 次）`;
        try {
          task.queueJobId = await this.queue.enqueue(
            QUEUE_PUBLISH,
            { taskId: task.id, attempt: task.retryCount },
            { jobId: `pub-stale-${task.id}-${Date.now()}` },
          );
        } catch (e: any) {
          // 入队失败不能把任务留在 active：转人工，让运维在页面上看见
          task.status = 'manual';
          task.errorCode = 'REQUEUE_FAILED';
          task.errorMessage = `重新入队失败：${e?.message || e}（请手动重试）`;
        }
      }
      await this.publish.save(task);
      publishFixed += 1;
    }

    // 内存队列模式：API 进程重启会清空全部定时器，队列里的任务不会自己再跑。
    // 只回收「排期时间已过 5 分钟 + 15 分钟无更新」的 queued 任务，避免误触发仍在等待的定时任务。
    if (this.queue.driver === 'memory') {
      const orphanPublish = await this.publish.find({
        where: {
          status: 'queued',
          scheduledAt: LessThan(new Date(Date.now() - 5 * 60_000)),
          updatedAt: LessThan(publishBefore),
        },
        take: 50,
        order: { updatedAt: 'ASC' },
      });
      for (const task of orphanPublish) {
        try {
          task.queueJobId = await this.queue.enqueue(
            QUEUE_PUBLISH,
            { taskId: task.id, attempt: task.retryCount },
            { jobId: `pub-orphan-${task.id}-${Date.now()}` },
          );
          await this.publish.save(task);
          publishFixed += 1;
          this.logger.warn(`发布任务 #${task.id} 队列 job 丢失，已重新入队`);
        } catch (e: any) {
          this.logger.warn(`发布任务 #${task.id} 重新入队失败：${e?.message || e}`);
        }
      }
    }

    let genFixed = 0;
    const stuckGen = await this.gen.find({
      where: { status: 'running', updatedAt: LessThan(genBefore) },
      take: 100,
      order: { updatedAt: 'ASC' },
    });
    for (const task of stuckGen) {
      // 生成任务没有重试计数：先回退成「可重新执行」的状态，再由队列拉起一次
      task.status = 'failed';
      task.errorMessage = `生成任务超过 ${genMinutes} 分钟无进展，已判定为中断（请重新提交任务；若是模型侧超时，先检查服务商连通性）`;
      await this.gen.save(task);
      genFixed += 1;
    }

    // queued 但队列里已无 job 的生成任务（进程重启丢失内存任务）也拉一把
    const orphanGen = await this.gen.find({
      where: { status: 'queued', updatedAt: LessThan(genBefore) },
      take: 50,
      order: { updatedAt: 'ASC' },
    });
    for (const task of orphanGen) {
      try {
        task.queueJobId = await this.queue.enqueue(
          QUEUE_GENERATION,
          { taskId: task.id, attempt: 0 },
          { jobId: `gen-stale-${task.id}-${Date.now()}` },
        );
        await this.gen.save(task);
        genFixed += 1;
      } catch (e: any) {
        this.logger.warn(`生成任务 #${task.id} 重新入队失败：${e?.message || e}`);
      }
    }

    if (publishFixed || genFixed) {
      this.logger.warn(`卡死任务清扫：发布 ${publishFixed} 条，生成 ${genFixed} 条`);
    }
    return { publish: publishFixed, generation: genFixed };
  }
}
