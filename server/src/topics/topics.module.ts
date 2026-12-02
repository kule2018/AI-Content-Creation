import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TrendingTopic } from './entities/trending-topic.entity';
import { PlatformRuleUpdate } from '../compliance/entities/platform-rule-update.entity';
import { TopicsService } from './topics.service';
import { TopicsController } from './topics.controller';
import { AuthModule } from '../auth/auth.module';
import { ContentModule } from '../content/content.module';

@Module({
  // ContentModule：采纳选题时直接创建内容草稿（进入正常审核 → 发布链路）
  imports: [TypeOrmModule.forFeature([TrendingTopic, PlatformRuleUpdate]), AuthModule, ContentModule],
  controllers: [TopicsController],
  providers: [TopicsService],
  exports: [TopicsService],
})
export class TopicsModule {}
