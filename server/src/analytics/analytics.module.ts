import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AnalyticsService } from './analytics.service';
import { AnalyticsController } from './analytics.controller';
import { PublishTask } from '../publish/entities/publish-task.entity';
import { Content } from '../content/entities/content.entity';
import { EngagementComment } from '../engagement/entities/engagement-comment.entity';
import { EngagementSession } from '../engagement/entities/engagement-session.entity';
import { Lead } from '../engagement/entities/lead.entity';
import { Account } from '../accounts/entities/account.entity';
import { PublishMetric } from '../metrics/entities/publish-metric.entity';
import { PublishModule } from '../publish/publish.module';
import { AccountsModule } from '../accounts/accounts.module';
import { EngagementModule } from '../engagement/engagement.module';
import { ContentModule } from '../content/content.module';
import { AuthModule } from '../auth/auth.module';

/** 数据复盘（BI 聚合）模块。 */
@Module({
  imports: [
    TypeOrmModule.forFeature([PublishTask, Content, EngagementComment, EngagementSession, Lead, Account, PublishMetric]),
    PublishModule,
    AccountsModule,
    EngagementModule,
    ContentModule,
    // AuthModule：控制器上的 JwtAuthGuard / PermissionsGuard 依赖 AuthService 解析角色权限码
    AuthModule,
  ],
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
  exports: [AnalyticsService],
})
export class AnalyticsModule {}
