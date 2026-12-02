import { Injectable, Logger } from '@nestjs/common';
import { PublishService } from './publish.service';
import type { PublishJobData } from '../scheduler/task-queue';

/**
 * 发布队列消费者。
 * 只做一件事：把队列消息交给 PublishService.execute，并按约定抛错触发重试。
 * 业务状态机、限流、退避都在 Service 里，消费者保持无状态。
 */
@Injectable()
export class PublishProcessor {
  private readonly logger = new Logger(PublishProcessor.name);

  constructor(private readonly service: PublishService) {}

  /**
   * 处理一条发布任务。
   * @param data 队列数据
   * @throws 需要重试时抛出；限流 / 转人工等「不重试」场景内部已处理，不抛
   */
  async handle(data: PublishJobData): Promise<void> {
    try {
      await this.service.execute(data.taskId, data.attempt);
    } catch (err) {
      this.logger.warn(`任务 #${data.taskId} 执行异常，交给队列重试：${(err as Error).message}`);
      throw err;
    }
  }
}
