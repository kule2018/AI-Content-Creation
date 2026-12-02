import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SensitiveWordService } from './sensitive-word.service';
import { ComplianceRuleService } from './compliance-rule.service';
import { PlatformRuleService } from './platform-rule.service';
import { ConfigService } from './config.service';
import { ComplianceController } from './compliance.controller';
import { SensitiveWord } from './entities/sensitive-word.entity';
import { ComplianceRule } from './entities/compliance-rule.entity';
import { PlatformRuleUpdate } from './entities/platform-rule-update.entity';
import { SystemConfig } from './entities/system-config.entity';
import { MediaReview } from './entities/media-review.entity';
import { MediaModerationService } from './media-moderation.service';
import { Asset } from '../assets/entities/asset.entity';
import { AssetsModule } from '../assets/assets.module';
import { AuthModule } from '../auth/auth.module';

/** 合规模块：敏感词库、媒体审核、风控阈值、平台规则更新订阅。 */
@Module({
  // AuthModule：控制器上的 JwtAuthGuard / PermissionsGuard 依赖 AuthService 解析角色权限码
  // AssetsModule：媒体审核要读对象存储里的原始二进制（StorageService）
  imports: [
    TypeOrmModule.forFeature([SensitiveWord, ComplianceRule, PlatformRuleUpdate, SystemConfig, MediaReview, Asset]),
    AuthModule,
    AssetsModule,
  ],
  controllers: [ComplianceController],
  providers: [
    SensitiveWordService,
    ComplianceRuleService,
    PlatformRuleService,
    ConfigService,
    MediaModerationService,
  ],
  exports: [
    SensitiveWordService,
    ComplianceRuleService,
    PlatformRuleService,
    ConfigService,
    MediaModerationService,
  ],
})
export class ComplianceModule {}
