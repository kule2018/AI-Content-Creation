import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MetricsController } from './metrics.controller';
import { MetricsService } from './metrics.service';
import { PublishMetric } from './entities/publish-metric.entity';
import { PublishTask } from '../publish/entities/publish-task.entity';
import { AuthModule } from '../auth/auth.module';
import { AccountsModule } from '../accounts/accounts.module';
import { PublishModule } from '../publish/publish.module';

/**
 * 数据回填模块：从平台开放接口拉取已发布内容的数据，
 * 汇总给复盘 / 工作台使用。依赖发布器注册表，不重复实现平台调用。
 */
@Module({
  imports: [TypeOrmModule.forFeature([PublishMetric, PublishTask]), AuthModule, AccountsModule, PublishModule],
  controllers: [MetricsController],
  providers: [MetricsService],
  exports: [MetricsService],
})
export class MetricsModule {}
