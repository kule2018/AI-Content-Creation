import { Global, Module, OnApplicationShutdown } from '@nestjs/common';
import { EventsService } from './events.service';
import { EventsGateway } from './events.gateway';
import { AuthModule } from '../auth/auth.module';

/**
 * WebSocket 网关模块（全局）。
 * EventsService 全局可注入，业务模块（publish / accounts …）直接调用它发事件，
 * 不需要引入任何 socket.io 相关依赖。
 */
@Global()
@Module({
  imports: [AuthModule],
  providers: [EventsService, EventsGateway],
  exports: [EventsService],
})
export class GatewayModule implements OnApplicationShutdown {
  constructor(private readonly events: EventsService) {}

  onApplicationShutdown(): void {
    this.events.detach();
  }
}
