import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MonitoringService } from './monitoring.service';
import { MonitoringController } from './monitoring.controller';
import { WorkerHeartbeat } from './entities/worker-heartbeat.entity';
import { AuthModule } from '../auth/auth.module';
import { AccountsModule } from '../accounts/accounts.module';
import { PublishModule } from '../publish/publish.module';
import { EngagementModule } from '../engagement/engagement.module';

/** 可观测模块：Worker 心跳与运维总览。 */
@Module({
  imports: [
    TypeOrmModule.forFeature([WorkerHeartbeat]),
    AuthModule,
    AccountsModule,
    PublishModule,
    EngagementModule,
  ],
  controllers: [MonitoringController],
  providers: [MonitoringService],
  exports: [MonitoringService],
})
export class MonitoringModule {}
