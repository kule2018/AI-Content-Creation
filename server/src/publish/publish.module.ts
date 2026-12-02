import { Inject, Module, OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PublishService } from './publish.service';
import { PublishProcessor } from './publish.processor';
import { PublishController } from './publish.controller';
import { PublishTask } from './entities/publish-task.entity';
import { PublisherRegistry } from './publishers/publisher.registry';
import { XiaohongshuPublisher } from './publishers/xiaohongshu.publisher';
import { DouyinPublisher } from './publishers/douyin.publisher';
import { BilibiliPublisher } from './publishers/bilibili.publisher';
import { KuaishouPublisher } from './publishers/kuaishou.publisher';
import { WechatPublisher } from './publishers/wechat.publisher';
import { WeiboPublisher } from './publishers/weibo.publisher';
import { ToutiaoPublisher } from './publishers/toutiao.publisher';
import { ZhihuPublisher } from './publishers/zhihu.publisher';
import { AuthModule } from '../auth/auth.module';
import { AccountsModule } from '../accounts/accounts.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ComplianceModule } from '../compliance/compliance.module';
import { ContentModule } from '../content/content.module';
import { AssetsModule } from '../assets/assets.module';
import { EngagementModule } from '../engagement/engagement.module';
import { QUEUE_PUBLISH, TASK_QUEUE, type TaskQueue } from '../scheduler/task-queue';
import { MemoryTaskQueue } from '../scheduler/memory-task-queue';

/**
 * 发布模块：任务编排 + 队列消费者 + 平台发布器注册表。
 *
 * 内存队列模式下（无 Redis），本模块在启动时把自己的处理器挂到队列上，
 * 让「创建 → 排队 → 执行 → 重试」这条链路不依赖 Redis 也能完整跑通。
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([PublishTask]),
    AuthModule,
    AccountsModule,
    NotificationsModule,
    ComplianceModule,
    ContentModule,
    AssetsModule,
    EngagementModule,
  ],
  controllers: [PublishController],
  providers: [
    PublishService,
    PublishProcessor,
    PublisherRegistry,
    XiaohongshuPublisher,
    DouyinPublisher,
    BilibiliPublisher,
    KuaishouPublisher,
    WechatPublisher,
    WeiboPublisher,
    ToutiaoPublisher,
    ZhihuPublisher,
  ],
  exports: [PublishService, PublishProcessor, PublisherRegistry],
})
export class PublishModule implements OnModuleInit {
  constructor(
    @Inject(TASK_QUEUE) private readonly queue: TaskQueue,
    private readonly processor: PublishProcessor,
  ) {}

  onModuleInit(): void {
    if (this.queue.driver === 'memory') {
      (this.queue as MemoryTaskQueue).registerHandler(QUEUE_PUBLISH, (data) => this.processor.handle(data));
    }
  }
}
