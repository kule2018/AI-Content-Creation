import { Injectable, Logger } from '@nestjs/common';
import { ContentService } from './content.service';
import type { PublishJobData } from '../scheduler/task-queue';

/** 生成队列消费者：把队列消息交给 ContentService.runGeneration，失败抛出触发重试。 */
@Injectable()
export class GenerationProcessor {
  private readonly logger = new Logger(GenerationProcessor.name);

  constructor(private readonly service: ContentService) {}

  async handle(data: PublishJobData): Promise<void> {
    try {
      await this.service.runGeneration(data.taskId, data.attempt || 0);
    } catch (err) {
      this.logger.warn(`生成任务 #${data.taskId} 执行异常：${(err as Error).message}`);
      throw err;
    }
  }
}
