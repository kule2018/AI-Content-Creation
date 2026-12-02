import http from './http';
import { mock } from './mock';
import { USE_MOCK } from './config';

/** 通知级别：success 用于「已自动恢复」这类正向回执 */
export type NotificationLevel = 'info' | 'success' | 'warning' | 'danger';
/** 通知分类，与后端 NOTIFICATION_CATEGORIES 对齐 */
export type NotificationCategory = 'publish' | 'account' | 'engagement' | 'compliance' | 'system';

/** 站内通知（与 server/src/notifications/entities/notification.entity.ts 对齐） */
export interface AppNotification {
  id: number;
  teamId: number | null;
  level: NotificationLevel;
  category: NotificationCategory;
  title: string;
  text: string;
  linkPath?: string | null;
  source?: string | null;
  read: boolean;
  readAt?: string | Date | null;
  createdAt: string | Date;
}

export interface NotificationStats {
  total: number;
  unread: number;
  byLevel: Record<string, number>;
  byCategory: Record<string, number>;
}

/** 通知中心接口（/api/notifications/*） */
export const notificationsApi = {
  list: async (q: Record<string, any> = {}): Promise<{ list: AppNotification[]; total: number }> =>
    USE_MOCK ? mock.listNotifications(q) : http.get('/notifications', { params: q }),

  unreadCount: async (teamId?: number): Promise<{ count: number }> =>
    USE_MOCK ? mock.notificationUnreadCount(teamId) : http.get('/notifications/unread-count', { params: { teamId } }),

  stats: async (teamId?: number): Promise<NotificationStats> =>
    USE_MOCK ? mock.notificationStats(teamId) : http.get('/notifications/stats', { params: { teamId } }),

  markRead: async (id: number): Promise<AppNotification> =>
    USE_MOCK ? mock.markNotificationRead(id) : http.post(`/notifications/${id}/read`),

  markAllRead: async (teamId?: number): Promise<{ affected: number }> =>
    USE_MOCK ? mock.markAllNotificationsRead(teamId) : http.post('/notifications/read-all', undefined, { params: { teamId } }),

  clearRead: async (teamId?: number): Promise<{ affected: number }> =>
    USE_MOCK ? mock.clearReadNotifications(teamId) : http.delete('/notifications/read', { params: { teamId } }),

  remove: async (id: number): Promise<{ id: number }> =>
    USE_MOCK ? mock.removeNotification(id) : http.delete(`/notifications/${id}`),

  /** 手动补发（管理员联调 / 演示「实时推送」链路） */
  create: async (dto: Record<string, any>): Promise<AppNotification> =>
    USE_MOCK ? mock.pushNotification(dto) : http.post('/notifications', dto),

  /** 通知偏好（告警订阅）：缺省分类默认开启 */
  getPreferences: async (): Promise<Record<string, boolean>> =>
    USE_MOCK ? mock.notificationPreferences() : http.get('/notifications/preferences'),

  /** 设置通知偏好（告警订阅）：按分类开关 */
  setPreferences: async (items: { category: string; enabled: boolean }[]): Promise<Record<string, boolean>> =>
    USE_MOCK ? mock.setNotificationPreferences(items) : http.put('/notifications/preferences', { items }),
};
