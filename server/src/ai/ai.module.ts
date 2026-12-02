import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiService } from './ai.service';
import { AiUsageService } from './ai-usage.service';
import { AiController } from './ai.controller';
import { AiProvider } from './entities/ai-provider.entity';
import { AiModel } from './entities/ai-model.entity';
import { AiUsageLog } from './entities/ai-usage-log.entity';
import { ImageGeneration } from './entities/image-generation.entity';
import { CommonModule } from '../common/common.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { SettingsModule } from '../settings/settings.module';
import { AuthModule } from '../auth/auth.module';

/** AI 能力模块：对外导出 AiService（调用）与 AiUsageService（成本核算）。 */
@Module({
  // AuthModule：控制器上的 JwtAuthGuard / PermissionsGuard 需要 AuthService 解析角色权限码
  imports: [TypeOrmModule.forFeature([AiProvider, AiModel, AiUsageLog, ImageGeneration]), CommonModule, NotificationsModule, SettingsModule, AuthModule],
  controllers: [AiController],
  providers: [AiService, AiUsageService],
  exports: [AiService, AiUsageService],
})
export class AiModule {}
