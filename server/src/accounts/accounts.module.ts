import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccountsService } from './accounts.service';
import { AccountsController } from './accounts.controller';
import { OAuthService } from './oauth.service';
import { OAuthController } from './oauth.controller';
import { Account } from './entities/account.entity';
import { OAuthState } from './entities/oauth-state.entity';
import { AuthModule } from '../auth/auth.module';
import { NotificationsModule } from '../notifications/notifications.module';

/** 矩阵账号模块：账号资产、凭证加密、环境隔离、健康度与 OAuth 授权。 */
@Module({
  imports: [TypeOrmModule.forFeature([Account, OAuthState]), AuthModule, NotificationsModule],
  controllers: [AccountsController, OAuthController],
  providers: [AccountsService, OAuthService],
  // OAuthService 导出给定时任务（令牌自动刷新）使用
  exports: [AccountsService, OAuthService],
})
export class AccountsModule {}
