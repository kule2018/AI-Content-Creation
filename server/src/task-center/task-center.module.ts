import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TaskCenterController } from './task-center.controller';
import { TaskCenterService } from './task-center.service';
import { PublishTask } from '../publish/entities/publish-task.entity';
import { Content } from '../content/entities/content.entity';
import { AuthModule } from '../auth/auth.module';

/**
 * 任务中心模块：只读聚合（发布中 / 待审核 / 失败待处理），
 * 供顶栏抽屉展示真实任务，不再依赖前端演示数据。
 */
@Module({
  imports: [TypeOrmModule.forFeature([PublishTask, Content]), AuthModule],
  controllers: [TaskCenterController],
  providers: [TaskCenterService],
  exports: [TaskCenterService],
})
export class TaskCenterModule {}
