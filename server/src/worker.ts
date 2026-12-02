import 'reflect-metadata';
import { Logger, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DatabaseModule } from './database.module';
import { CommonModule } from './common/common.module';
import { AuditModule } from './common/audit/audit.module';
import { SchedulerModule } from './scheduler/scheduler.module';
import { AccountsModule } from './accounts/accounts.module';
import { PublishModule } from './publish/publish.module';
import { PublishProcessor } from './publish/publish.processor';
import { ContentModule } from './content/content.module';
import { GenerationProcessor } from './content/content.processor';
import { QUEUE_GENERATION, QUEUE_PUBLISH } from './scheduler/task-queue';
import { loadEnvFiles } from './common/env';

// Worker 同样直接读 process.env（REDIS_ENABLED / DB_*），必须先加载 .env
loadEnvFiles();
import { MonitoringModule } from './monitoring/monitoring.module';
import { MonitoringService } from './monitoring/monitoring.service';
import { PlatformsModule } from './platforms/platforms.module';

/**
 * Worker 独立进程入口（与 API 进程分离，可水平扩容）。
 *
 *  - REDIS_ENABLED=true：启动 BullMQ Worker 消费 publish 与 generation 两个队列
 *    （generation 队列如果没人消费，AI 生成任务会永远停在 queued，前端一直转圈）；
 *  - 否则：内存队列模式，任务在 API 进程内执行，本进程只挂起待命并提示。
 *
 * 优雅关闭：收到 SIGTERM / SIGINT 时先停止接收新任务，
 * 等待进行中的任务结束后再关闭连接，重启不会丢未完成任务。
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env' }),
    DatabaseModule,
    CommonModule,
    AuditModule,
    SchedulerModule,
    AccountsModule,
    PublishModule,
    ContentModule,
    MonitoringModule,
    // 自定义平台发布器由 PlatformsService.onModuleInit 动态注册进 PublisherRegistry。
    // Worker 才是真正执行发布的进程，缺了它自定义平台会全部落到 PLATFORM_NOT_SUPPORTED。
    PlatformsModule,
  ],
})
class WorkerModule {}

/** 心跳间隔（毫秒）：超过 60s 未上报，监控页会把该实例标记为离线 */
const HEARTBEAT_INTERVAL = 15_000;

async function bootstrap(): Promise<void> {
  const logger = new Logger('Worker');
  const app = await NestFactory.createApplicationContext(WorkerModule, { logger: ['log', 'warn', 'error'] });
  app.enableShutdownHooks();

  const config = app.get(ConfigService);
  const redisEnabled = (config.get<string>('REDIS_ENABLED') || 'false') === 'true';

  // Worker 身份：同机多实例靠 WORKER_ID 区分，缺省用随机串
  const workerId = config.get<string>('WORKER_ID') || `worker-${process.pid}-${Date.now()}`;
  const monitoring = app.get(MonitoringService);
  // 本进程消费的所有队列都要上报心跳，监控页才能看出哪个队列有实例在跑
  const queueNames = [QUEUE_PUBLISH, QUEUE_GENERATION];
  // 心跳表按 workerId 唯一（一行代表一个进程）：并发写两行会互相覆盖 queueName，
  // 这里一次性上报本进程消费的队列集合。
  const beat = () => {
    void monitoring.heartbeat({ workerId, queueName: queueNames.join(','), status: 'online' });
  };
  let heartbeatTimer: NodeJS.Timeout | undefined;

  if (!redisEnabled) {
    // 内存队列模式本进程不消费任何队列，绝不能上报 online：
    // 否则监控页会出现一个「在线但不干活」的实例，掩盖真实的消费者缺失。
    const shutdownLocal = async () => {
      clearInterval(heartbeatTimer);
      await monitoring.markOffline(workerId).catch(() => undefined);
      await app.close().catch(() => undefined);
      process.exit(0);
    };
    process.on('SIGTERM', () => void shutdownLocal());
    process.on('SIGINT', () => void shutdownLocal());
    logger.warn('内存队列模式：任务在 API 进程内执行，无需独立 Worker（生产请配置 Redis 并置 REDIS_ENABLED=true）');
    return;
  }

  // 只有真正消费队列的进程才上报心跳
  heartbeatTimer = setInterval(beat, HEARTBEAT_INTERVAL);
  heartbeatTimer.unref?.();
  beat();

  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { Worker } = require('bullmq');
  const connection = {
    host: config.get<string>('REDIS_HOST') || '127.0.0.1',
    port: Number(config.get<string>('REDIS_PORT') || 6379),
    password: config.get<string>('REDIS_PASSWORD') || undefined,
  };

  // 每个队列一个 Worker：发布任务与 AI 生成任务互不影响，各自独立并发
  const consumers: { name: string; processor: { handle: (data: any) => Promise<any> } }[] = [
    { name: QUEUE_PUBLISH, processor: app.get(PublishProcessor) },
    { name: QUEUE_GENERATION, processor: app.get(GenerationProcessor) },
  ];
  const workers = consumers.map(({ name, processor }) => {
    const w = new Worker(name, async (job: any) => processor.handle(job.data), {
      connection,
      concurrency: Number(config.get<string>('WORKER_CONCURRENCY') || 5),
    });
    w.on('completed', (job: any) => logger.log(`[${name}] 任务完成 job=${job.id}`));
    w.on('failed', (job: any, err: Error) => logger.warn(`[${name}] 任务失败 job=${job?.id}: ${err?.message}`));
    return w;
  });

  const shutdown = async (signal: string) => {
    logger.log(`收到 ${signal}，正在优雅关闭…`);
    clearInterval(heartbeatTimer);
    await monitoring.markOffline(workerId);
    await Promise.all(workers.map((w) => w.close().catch(() => undefined)));
    await app.close();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));

  logger.log(
    `Worker 已启动：队列 ${consumers.map((c) => c.name).join(' / ')}，并发 ${config.get('WORKER_CONCURRENCY') || 5}`,
  );
}

void bootstrap();
