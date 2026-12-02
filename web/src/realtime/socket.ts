import { io, type Socket } from 'socket.io-client';
import { USE_MOCK } from '@/api/config';
import { TOKEN_KEY } from '@/api/http';

/**
 * Socket.IO 客户端（单例）。
 * 演示模式（无后端）不建立连接，前端自动回落到静态演示数据。
 */
let socket: Socket | null = null;

export type RealtimeHandler = (name: string, payload: any) => void;

/** 建立连接；重复调用安全 */
export function connectRealtime(onEvent: RealtimeHandler, onStatus: (connected: boolean) => void): void {
  if (USE_MOCK) {
    onStatus(false);
    return;
  }
  if (socket) return;

  socket = io({
    path: '/socket.io',
    transports: ['websocket', 'polling'],
    auth: { token: localStorage.getItem(TOKEN_KEY) || '' },
    reconnectionDelay: 2000,
    reconnectionAttempts: 10,
  });

  socket.on('connect', () => onStatus(true));
  socket.on('disconnect', () => onStatus(false));
  socket.on('connect_error', () => onStatus(false));
  socket.on('task:update', (p: any) => onEvent('task:update', p));
  socket.on('notify', (p: any) => onEvent('notify', p));
}

/** 断开并清理 */
export function disconnectRealtime(): void {
  if (!socket) return;
  socket.removeAllListeners();
  socket.disconnect();
  socket = null;
}

/** 当前是否已连接（供 UI 展示状态点） */
export function isRealtimeConnected(): boolean {
  return !!socket?.connected;
}
