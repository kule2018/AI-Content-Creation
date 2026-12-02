import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AiModule } from './ai/ai.module';
import { PromptModule } from './prompt/prompt.module';
import { McpModule } from './mcp/mcp.module';
import { DatabaseModule } from './database.module';
import { SchedulerModule } from './scheduler/scheduler.module';
import { PublishModule } from './publish/publish.module';
import { GatewayModule } from './gateway/gateway.module';
import { AuthModule } from './auth/auth.module';
import { AccountsModule } from './accounts/accounts.module';
import { AssetsModule } from './assets/assets.module';
import { ContentModule } from './content/content.module';
import { EngagementModule } from './engagement/engagement.module';
import { MonitoringModule } from './monitoring/monitoring.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { ComplianceModule } from './compliance/compliance.module';
import { PlatformsModule } from './platforms/platforms.module';
import { SettingsModule } from './settings/settings.module';
import { NotificationsModule } from './notifications/notifications.module';
import { MetricsModule } from './metrics/metrics.module';
import { KnowledgeModule } from './knowledge/knowledge.module';
import { TasksModule } from './tasks/tasks.module';
import { TaskCenterModule } from './task-center/task-center.module';
import { TopicsModule } from './topics/topics.module';
import { ExperimentsModule } from './experiments/experiments.module';
import { SearchModule } from './search/search.module';
import { OpenApiModule } from './openapi/open-api.module';
import { OpsModule } from './ops/ops.module';
import { AuditModule } from './common/audit/audit.module';
import { HealthController } from './health.controller';
import { CommonModule } from './common/common.module';

/**
 * 根模块：全局配置 + MySQL 连接 + 业务模块注册。
 * 实体通过 autoLoadEntities 自动收集，新增实体无需在此登记。
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env' }),
    DatabaseModule,
    CommonModule,
    AuditModule,
    SchedulerModule,
    AuthModule,
    AccountsModule,
    AssetsModule,
    PublishModule,
    ContentModule,
    EngagementModule,
    MonitoringModule,
    AnalyticsModule,
    ComplianceModule,
    PlatformsModule,
    SettingsModule,
    NotificationsModule,
    MetricsModule,
    KnowledgeModule,
    TasksModule,
    TaskCenterModule,
    TopicsModule,
    ExperimentsModule,
    SearchModule,
    OpenApiModule,
    OpsModule,
    GatewayModule,
    AiModule,
    PromptModule,
    McpModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
