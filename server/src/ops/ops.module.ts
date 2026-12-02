import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OpsController } from './ops.controller';
import { OpsService } from './ops.service';
import { OpsTask } from './entities/ops-task.entity';
import { AuthModule } from '../auth/auth.module';
import { AiModule } from '../ai/ai.module';

/** 内容生产协作台：工单 CRUD + 看板统计 + AI 目标拆解。AuditService 为全局模块，无需在此登记。 */
@Module({
  imports: [TypeOrmModule.forFeature([OpsTask]), AuthModule, AiModule],
  controllers: [OpsController],
  providers: [OpsService],
  exports: [OpsService],
})
export class OpsModule {}
