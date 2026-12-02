import { forwardRef, Inject, Module, OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ContentService } from './content.service';
import { ContentVariantService } from './content-variant.service';
import { ContentController } from './content.controller';
import { GenerationProcessor } from './content.processor';
import { Content } from './entities/content.entity';
import { ContentVersion } from './entities/content-version.entity';
import { GenerationTask } from './entities/generation-task.entity';
import { AuthModule } from '../auth/auth.module';
import { AiModule } from '../ai/ai.module';
import { ComplianceModule } from '../compliance/compliance.module';
import { PromptModule } from '../prompt/prompt.module';
import { AssetsModule } from '../assets/assets.module';
import { KnowledgeModule } from '../knowledge/knowledge.module';
import { OpenApiModule } from '../openapi/open-api.module';
import { RenderModule } from '../render/render.module';
import { QUEUE_GENERATION, TASK_QUEUE, type TaskQueue } from '../scheduler/task-queue';
import { MemoryTaskQueue } from '../scheduler/memory-task-queue';

/**
 * 创作台模块：内容草稿、AI 生成、审核工作流、视频 / 文本生成任务。
 * 与发布模块类似，内存队列模式下在启动时注册自己的队列处理器。
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([Content, ContentVersion, GenerationTask]),
    AuthModule,
    AiModule,
    PromptModule,
    AssetsModule,
    ComplianceModule,
    KnowledgeModule,
    RenderModule,
    forwardRef(() => OpenApiModule),
  ],
  controllers: [ContentController],
  providers: [ContentService, ContentVariantService, GenerationProcessor],
  // 导出消费者：Worker 进程需要它消费 generation 队列（Redis 模式下 handler 不在 API 进程注册）
  exports: [ContentService, ContentVariantService, GenerationProcessor],
})
export class ContentModule implements OnModuleInit {
  constructor(
    @Inject(TASK_QUEUE) private readonly queue: TaskQueue,
    private readonly processor: GenerationProcessor,
  ) {}

  onModuleInit(): void {
    if (this.queue.driver === 'memory') {
      (this.queue as MemoryTaskQueue).registerHandler(QUEUE_GENERATION, (data) => this.processor.handle(data));
    }
  }
}
