import { Global, Inject, Module, OnApplicationShutdown } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TASK_QUEUE, type TaskQueue } from './task-queue';
import { RateLimitPolicy } from './entities/rate-limit-policy.entity';
import { RatePolicyService } from './rate-policy.service';
import { RatePolicyController } from './rate-policy.controller';
import { BullTaskQueue } from './bull-task-queue';
import { MemoryTaskQueue } from './memory-task-queue';
import { RateLimiterService } from './rate-limiter.service';
import { AuthModule } from '../auth/auth.module';

/**
 * 调度模块（全局）：
 *  - REDIS_ENABLED=true  → BullMQ + Redis 队列（生产）
 *  - 否则               → 进程内定时队列（无 Redis 也能跑通完整链路）
 * 业务层只依赖 TASK_QUEUE 令牌，切换驱动零改动。
 */
@Global()
@Module({
  // AuthModule：RatePolicyController 上的 JwtAuthGuard / PermissionsGuard 依赖 AuthService 解析角色权限码
  imports: [ConfigModule, TypeOrmModule.forFeature([RateLimitPolicy]), AuthModule],
  controllers: [RatePolicyController],
  providers: [
    RatePolicyService,
    RateLimiterService,
    {
      provide: TASK_QUEUE,
      inject: [ConfigService],
      useFactory: (config: ConfigService): TaskQueue => {
        const enabled = (config.get<string>('REDIS_ENABLED') || 'false') === 'true';
        if (enabled) {
          return new BullTaskQueue({
            host: config.get<string>('REDIS_HOST') || '127.0.0.1',
            port: Number(config.get<string>('REDIS_PORT') || 6379),
            password: config.get<string>('REDIS_PASSWORD') || undefined,
          });
        }
        // 内存队列的执行器在 PublishModule 启动时注入（见 publish.module.ts）
        return new MemoryTaskQueue();
      },
    },
  ],
  exports: [TASK_QUEUE, RateLimiterService, RatePolicyService],
})
export class SchedulerModule implements OnApplicationShutdown {
  constructor(@Inject(TASK_QUEUE) private readonly queue: TaskQueue) {}

  /** 优雅关闭：退出前先关闭队列连接，避免任务状态卡在 active */
  async onApplicationShutdown(): Promise<void> {
    await this.queue.close();
  }
}
