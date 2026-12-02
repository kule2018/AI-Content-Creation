import { Injectable, Logger } from '@nestjs/common';
import type { Server } from 'socket.io';

/** 任务状态事件（与前端 src/realtime/types.ts 保持一致） */
export interface TaskEventPayload {
  taskId: number;
  teamId?: number | null;
  accountId?: number | null;
  platform?: string;
  title?: string;
  status: string;
  errorCode?: string | null;
  errorMessage?: string | null;
  scheduledAt?: Date | string | null;
  platformPostId?: string | null;
  /** 事件时间（ISO） */
  at: string;
}

/** 通知事件（告警类：连续失败、限流率突增、登录态过期） */
export interface NotifyPayload {
  level: 'info' | 'warning' | 'danger';
  text: string;
  teamId?: number | null;
  at: string;
}

/**
 * 事件发布服务（业务侧唯一出口）。
 *
 * 设计原则：业务服务只发事件，不感知 WebSocket ——
 * 房间管理、鉴权、推送全部留给 EventsGateway（薄层），实时逻辑不渗入业务层。
 * 网关未初始化时（如 Worker 进程）emit 为空操作，不影响业务流程。
 */
@Injectable()
export class EventsService {
  private readonly logger = new Logger(EventsService.name);
  private server: Server | null = null;

  /** 由 EventsGateway 在 afterInit 时注入 */
  attach(server: Server): void {
    this.server = server;
  }

  detach(): void {
    this.server = null;
  }

  get ready(): boolean {
    return !!this.server;
  }

  /**
   * 推送任务状态变化：
   *  - 管理员看板（all）始终收到；
   *  - 有 teamId → 团队房间；无 teamId（平台级任务）→ global 房间（所有普通成员）。
   */
  taskUpdate(payload: TaskEventPayload): void {
    if (!this.server) return;
    this.server.to('all').emit('task:update', payload);
    if (payload.teamId) this.server.to(`team:${payload.teamId}`).emit('task:update', payload);
    else this.server.to('global').emit('task:update', payload);
    this.logger.debug(`推送 task:update #${payload.taskId} → ${payload.status}`);
  }

  /** 推送通知 / 告警（同上：团队事件走团队房间，全局事件走 global） */
  notify(payload: NotifyPayload): void {
    if (!this.server) return;
    this.server.to('all').emit('notify', payload);
    if (payload.teamId) this.server.to(`team:${payload.teamId}`).emit('notify', payload);
    else this.server.to('global').emit('notify', payload);
  }
}
