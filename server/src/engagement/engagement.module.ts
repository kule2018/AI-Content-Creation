import { forwardRef, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EngagementService } from './engagement.service';
import { PublicRateLimitGuard } from '../common/guards/public-rate-limit.guard';
import { EngagementController } from './engagement.controller';
import { FrequencyCounterService } from './frequency-counter.service';
import { EngagementComment } from './entities/engagement-comment.entity';
import { EngagementSession } from './entities/engagement-session.entity';
import { EngagementMessage } from './entities/engagement-message.entity';
import { Lead } from './entities/lead.entity';
import { LeadActivity } from './entities/lead-activity.entity';
import { Contact } from './entities/contact.entity';
import { ChannelCost } from './entities/channel-cost.entity';
import { LeadForm } from './entities/lead-form.entity';
import { EngagementPublishedContent } from './entities/engagement-published-content.entity';
import { ReplyRule } from './entities/reply-rule.entity';
import { AuthModule } from '../auth/auth.module';
import { AiModule } from '../ai/ai.module';
import { AccountsModule } from '../accounts/accounts.module';
import { ComplianceModule } from '../compliance/compliance.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ExperimentsModule } from '../experiments/experiments.module';
import { OpenApiModule } from '../openapi/open-api.module';

/** 智能获客模块：评论互动闭环、私信收件箱、线索归因、话术与风控规则。 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      EngagementComment,
      EngagementSession,
      EngagementMessage,
      Lead,
      LeadActivity,
      Contact,
      ChannelCost,
      LeadForm,
      EngagementPublishedContent,
      ReplyRule,
    ]),
    AuthModule,
    AiModule,
    AccountsModule,
    ComplianceModule,
    NotificationsModule,
    ExperimentsModule,
    forwardRef(() => OpenApiModule),
  ],
  controllers: [EngagementController],
  providers: [EngagementService, FrequencyCounterService, PublicRateLimitGuard],
  exports: [EngagementService],
})
export class EngagementModule {}
