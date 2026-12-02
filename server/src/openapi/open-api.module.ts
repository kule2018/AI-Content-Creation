import { forwardRef, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApiKey } from './entities/api-key.entity';
import { Webhook } from './entities/webhook.entity';
import { ApiKeyGuard } from './guards/api-key.guard';
import { OpenApiService } from './open-api.service';
import { OpenApiController } from './open-api.controller';
import { AuthModule } from '../auth/auth.module';
import { ContentModule } from '../content/content.module';
import { EngagementModule } from '../engagement/engagement.module';

/**
 * 开放 API 模块：API Key 鉴权 + 密钥/Webhook 管理 + 对外内容端点。
 *
 * 与 ContentModule 双向引用（开放端点注入 ContentService，ContentService 在内容创建时触发 Webhook），
 * 故两处均用 forwardRef 破除循环依赖。
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([ApiKey, Webhook]),
    AuthModule,
    forwardRef(() => ContentModule),
    forwardRef(() => EngagementModule),
  ],
  controllers: [OpenApiController],
  providers: [OpenApiService, ApiKeyGuard],
  exports: [OpenApiService],
})
export class OpenApiModule {}
