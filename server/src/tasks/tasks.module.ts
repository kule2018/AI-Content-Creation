import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MetricsModule } from '../metrics/metrics.module';
import { AccountsModule } from '../accounts/accounts.module';
import { AssetsModule } from '../assets/assets.module';
import { EngagementModule } from '../engagement/engagement.module';
import { SchedulerModule } from '../scheduler/scheduler.module';
import { PublishTask } from '../publish/entities/publish-task.entity';
import { GenerationTask } from '../content/entities/generation-task.entity';
import { CronTasksService } from './cron-tasks.service';
import { StaleTaskService } from './stale-task.service';

/**
 * 后台任务模块。
 * 只依赖已导出的业务服务与实体，不反向依赖发布 / 调度模块的 Service，避免循环引用。
 */
@Module({
  imports: [
    MetricsModule,
    AccountsModule,
    AssetsModule,
    // 跟进提醒：到期线索聚合推送（按天去重）
    EngagementModule,
    // 队列抽象（TASK_QUEUE）用于把卡死任务重新入队
    SchedulerModule,
    TypeOrmModule.forFeature([PublishTask, GenerationTask]),
  ],
  providers: [CronTasksService, StaleTaskService],
  exports: [StaleTaskService],
})
export class TasksModule {}
