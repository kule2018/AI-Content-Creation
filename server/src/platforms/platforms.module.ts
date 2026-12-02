import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PlatformsService } from './platforms.service';
import { PlatformIngestService } from './platform-ingest.service';
import { PlatformsController } from './platforms.controller';
import { CustomPlatform } from './entities/custom-platform.entity';
import { Account } from '../accounts/entities/account.entity';
import { EngagementComment } from '../engagement/entities/engagement-comment.entity';
import { EngagementSession } from '../engagement/entities/engagement-session.entity';
import { PublishModule } from '../publish/publish.module';
import { AuthModule } from '../auth/auth.module';

/**
 * 平台配置模块：以视图展示「平台发布器注册表」与各平台接入能力，
 * 并支持手动新增 / 编辑 / 删除自定义平台（动态注册通用发布器）。
 * 复用 PublishModule 的 PublisherRegistry 判断哪些平台已真正接入。
 */
@Module({
  // AuthModule：控制器上的 JwtAuthGuard / PermissionsGuard 依赖 AuthService 解析角色权限码
  imports: [
    TypeOrmModule.forFeature([CustomPlatform, Account, EngagementComment, EngagementSession]),
    PublishModule,
    AuthModule,
  ],
  controllers: [PlatformsController],
  providers: [PlatformsService, PlatformIngestService],
  exports: [PlatformsService, PlatformIngestService],
})
export class PlatformsModule {}
