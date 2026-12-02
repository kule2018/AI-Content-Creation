import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import { connectRealtime, disconnectRealtime } from '@/realtime/socket';
import { useNotificationStore } from '@/stores/notifications';

/** 任务状态事件（与后端 gateway/events.service.ts 对齐） */
export interface TaskEvent {
  taskId: number;
  teamId?: number | null;
  accountId?: number | null;
  platform?: string;
  title?: string;
  status: string;
  errorCode?: string | null;
  errorMessage?: string | null;
  scheduledAt?: string | null;
  platformPostId?: string | null;
  at: string;
}

export interface NotifyEvent {
  level: 'info' | 'warning' | 'danger';
  text: string;
  at: string;
}

/** 最多保留的事件条数，防止长时间运行内存膨胀 */
const MAX_EVENTS = 100;

/**
 * 实时状态仓库：接收 WebSocket 推送的任务状态与告警。
 * 任务中心的数据来源是 /api/tasks/center 接口，connected 只用来提示实时通道状态
 * 并触发一次刷新，不再回落到任何演示数据。
 */
export const useRealtimeStore = defineStore('realtime', () => {
  const connected = ref(false);
  const events = ref<TaskEvent[]>([]);
  const notifications = ref<NotifyEvent[]>([]);
  /** 需要提示给用户的事件（由布局消费后清空） */
  const pendingToasts = ref<{ level: string; text: string }[]>([]);

  function handle(name: string, payload: any): void {
    if (name === 'task:update') {
      const evt = payload as TaskEvent;
      // 同一任务只保留最新状态，避免列表里出现重复条目
      const idx = events.value.findIndex((e) => e.taskId === evt.taskId);
      if (idx >= 0) events.value.splice(idx, 1);
      events.value.unshift(evt);
      if (events.value.length > MAX_EVENTS) events.value.length = MAX_EVENTS;

      if (evt.status === 'completed') pendingToasts.value.push({ level: 'success', text: `任务 #${evt.taskId} 发布成功` });
      if (evt.status === 'failed') pendingToasts.value.push({ level: 'warning', text: `任务 #${evt.taskId} 发布失败，正在重试` });
      if (evt.status === 'manual') pendingToasts.value.push({ level: 'error', text: `任务 #${evt.taskId} 需人工介入` });
      return;
    }
    if (name === 'notify') {
      notifications.value.unshift(payload as NotifyEvent);
      if (notifications.value.length > MAX_EVENTS) notifications.value.length = MAX_EVENTS;
      // 告警已由后端落库：通知中心重新拉取，保证抽屉内容与未读角标一致
      useNotificationStore().onRealtimeNotify();
    }
  }

  function start(): void {
    connectRealtime(handle, (v) => (connected.value = v));
  }

  function stop(): void {
    disconnectRealtime();
    connected.value = false;
  }

  /** 取出并清空待提示消息 */
  function drainToasts(): { level: string; text: string }[] {
    const list = [...pendingToasts.value];
    pendingToasts.value = [];
    return list;
  }

  /** 进行中 + 失败的任务数（角标） */
  const alertCount = computed(
    () => events.value.filter((e) => ['queued', 'active', 'failed', 'manual'].includes(e.status)).length,
  );

  return { connected, events, notifications, pendingToasts, alertCount, start, stop, drainToasts };
});
