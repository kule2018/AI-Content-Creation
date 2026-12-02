import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NotificationsService } from './notifications.service';
import { NotificationsController } from './notifications.controller';
import { Notification } from './entities/notification.entity';
import { NotificationPreference } from './entities/notification-preference.entity';
import { AuthModule } from '../auth/auth.module';

/**
 * 通知中心模块：站内告警持久化 + 未读计数 + 实时推送。
 * 导出 NotificationsService，发布 / 获客等模块注入后调用 push() 即可，
 * 不需要自己再碰 WebSocket 或通知表。
 */
@Module({
  imports: [TypeOrmModule.forFeature([Notification, NotificationPreference]), AuthModule],
  controllers: [NotificationsController],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
