import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import type { Server, Socket } from 'socket.io';
import { EventsService } from './events.service';
import { JwtStrategy, resolveJwtSecret } from '../auth/jwt.strategy';
import type { JwtPayload } from '../auth/jwt.strategy';

/** 握手时解析出的身份 */
interface ClientIdentity {
  userId?: number;
  teamId?: number | null;
  role?: string;
}

/**
 * WebSocket 跨域来源：配置了 CORS_ORIGINS 就只放行白名单；
 * 未配置时生产环境直接拒绝（与 HTTP 侧 main.ts 的策略保持一致），
 * 本地开发保持宽松以便联调（同源部署经 Nginx 反代，浏览器 Origin 无法预知）。
 */
function resolveWsOrigin(): boolean | string[] {
  const list = String(process.env.CORS_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (list.length) return list;
  return (process.env.NODE_ENV || '') === 'production' ? false : true;
}

/**
 * Socket.IO 网关（薄层）。
 * 只负责三件事：鉴权入房、房间管理、把 EventsService 的事件推给客户端。
 * 业务状态变化由各业务服务调用 EventsService 发布，网关不参与任何业务逻辑。
 *
 * 客户端连接：
 *   io('/', { auth: { token } }) 或  headers.authorization = 'Bearer xxx'
 * 房间：all（全局看板）、team:{teamId}（按团队隔离）
 */
@WebSocketGateway({ cors: { origin: resolveWsOrigin(), credentials: true }, namespace: '/' })
export class EventsGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(EventsGateway.name);

  @WebSocketServer()
  private server!: Server;

  constructor(
    private readonly events: EventsService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly jwtStrategy: JwtStrategy,
  ) {}

  afterInit(server: Server): void {
    this.events.attach(server);
    this.logger.log('WebSocket 网关已启动');
  }

  async handleConnection(client: Socket): Promise<void> {
    const identity = this.identify(client);
    const authEnabled = (this.config.get<string>('AUTH_ENABLED') ?? 'true') !== 'false';

    if (authEnabled && !identity.userId) {
      this.logger.warn(`拒绝未鉴权连接 ${client.id}`);
      client.emit('error', { message: '未授权' });
      client.disconnect(true);
      return;
    }

    // 令牌只证明「签发自谁」，不证明「现在仍然有效」：
    // 回查用户表，停用 / 删除 / 降权后立即断开，避免旧令牌继续接收实时消息。
    if (authEnabled && identity.userId) {
      try {
        const user = await this.jwtStrategy.validate({ sub: identity.userId } as JwtPayload);
        identity.role = user.role;
        identity.teamId = user.teamId;
      } catch {
        this.logger.warn(`拒绝已失效账号的实时连接 user=${identity.userId}`);
        client.emit('error', { message: '账号已停用或令牌失效' });
        client.disconnect(true);
        return;
      }
    }

    // 房间隔离：
    //  - all     ：管理员（跨团队看板）；
    //  - global  ：普通成员，只收 teamId 为空的全局通知 / 平台级任务，避免团队事件串台；
    //  - team:x  ：团队成员，收本团队事件；
    //  - user:x  ：定向通知。
    // 之前所有连接都进 all，等于把每家团队的发布标题、失败原因广播给所有在线客户端。
    if (!authEnabled) {
      void client.join('all');
      void client.join('global');
    } else if (identity.role === 'admin') {
      void client.join('all');
    } else if (identity.userId) {
      void client.join('global');
    }
    if (identity.teamId) void client.join(`team:${identity.teamId}`);
    if (identity.userId) void client.join(`user:${identity.userId}`);

    client.emit('hello', { ok: true, ...identity, at: new Date().toISOString() });
  }

  handleDisconnect(client: Socket): void {
    this.logger.debug(`客户端断开 ${client.id}`);
  }

  /** 从握手信息里解析 JWT（失败返回空身份，由调用方决定是否放行） */
  private identify(client: Socket): ClientIdentity {
    try {
      const raw =
        (client.handshake?.auth as any)?.token ||
        String(client.handshake?.headers?.authorization || '').replace(/^Bearer\s+/i, '');
      if (!raw) return {};
      const payload: any = this.jwt.verify(raw, { secret: resolveJwtSecret(this.config) });
      return { userId: payload?.sub, teamId: payload?.teamId ?? null, role: payload?.role };
    } catch {
      return {};
    }
  }
}
