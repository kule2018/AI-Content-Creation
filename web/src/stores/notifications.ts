import { computed, ref, watch } from 'vue';
import { defineStore } from 'pinia';
import { notificationsApi, type AppNotification, type NotificationStats } from '@/api/notifications';
import { useAuthStore } from '@/stores/auth';

/** 抽屉一次展示的条数：通知中心是「即时处理」场景，不做深度分页 */
const PAGE_SIZE = 50;

/**
 * 通知中心仓库。
 *
 * 数据口径：以后端落库的通知为准（未读数、已读、历史都来自接口），
 * WebSocket 的 `notify` 事件只负责「触发一次拉取」，避免前端自造一条假通知后刷新消失。
 * 演示模式（内置 Mock）下所有方法直接操作内存数据，交互完全一致。
 */
export const useNotificationStore = defineStore('notifications', () => {
  const auth = useAuthStore();

  const list = ref<AppNotification[]>([]);
  const total = ref(0);
  const unread = ref(0);
  const stats = ref<NotificationStats | null>(null);
  const loading = ref(false);
  const loaded = ref(false);

  /** all / unread / read */
  const status = ref<'all' | 'unread' | 'read'>('all');
  const level = ref('');
  const category = ref('');
  const keyword = ref('');

  const hasUnread = computed(() => unread.value > 0);
  const unreadDanger = computed(() => (stats.value?.byLevel?.danger || 0) > 0);

  /** 拉取当前筛选条件下的列表 + 未读数 + 概览 */
  async function load(): Promise<void> {
    loading.value = true;
    try {
      const res = await notificationsApi.list({
        page: 1,
        pageSize: PAGE_SIZE,
        status: status.value,
        level: level.value || undefined,
        category: category.value || undefined,
        keyword: keyword.value || undefined,
        teamId: auth.teamId,
      });
      list.value = res.list || [];
      total.value = res.total || 0;
      loaded.value = true;
      await Promise.all([refreshUnread(), refreshStats()]);
    } finally {
      loading.value = false;
    }
  }

  async function refreshUnread(): Promise<void> {
    try {
      const res = await notificationsApi.unreadCount(auth.teamId);
      unread.value = res?.count ?? 0;
    } catch {
      /* 未读数失败不影响列表展示 */
    }
  }

  async function refreshStats(): Promise<void> {
    try {
      stats.value = await notificationsApi.stats(auth.teamId);
    } catch {
      /* 概览失败保持旧值 */
    }
  }

  /** 标记单条已读：先乐观更新，失败回滚 */
  async function markRead(id: number): Promise<void> {
    const row = list.value.find((n) => n.id === id);
    if (!row || row.read) return;
    const prev = row.read;
    row.read = true;
    unread.value = Math.max(0, unread.value - 1);
    try {
      await notificationsApi.markRead(id);
      void refreshStats();
    } catch {
      row.read = prev;
      unread.value += 1;
    }
  }

  async function markAllRead(): Promise<number> {
    const res = await notificationsApi.markAllRead(auth.teamId);
    list.value.forEach((n) => {
      n.read = true;
    });
    unread.value = 0;
    void refreshStats();
    return res?.affected ?? 0;
  }

  async function remove(id: number): Promise<void> {
    const row = list.value.find((n) => n.id === id);
    await notificationsApi.remove(id);
    list.value = list.value.filter((n) => n.id !== id);
    total.value = Math.max(0, total.value - 1);
    if (row && !row.read) unread.value = Math.max(0, unread.value - 1);
    void refreshStats();
  }

  async function clearRead(): Promise<number> {
    const res = await notificationsApi.clearRead(auth.teamId);
    list.value = list.value.filter((n) => !n.read);
    total.value = list.value.length;
    void refreshStats();
    return res?.affected ?? 0;
  }

  /** 切换筛选后重新拉取 */
  function setStatus(next: 'all' | 'unread' | 'read'): void {
    status.value = next;
    void load();
  }

  function setFilter(next: { level?: string; category?: string; keyword?: string }): void {
    if (next.level !== undefined) level.value = next.level;
    if (next.category !== undefined) category.value = next.category;
    if (next.keyword !== undefined) keyword.value = next.keyword;
    void load();
  }

  /* ---------------- 实时联动 ---------------- */

  let reloadTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * 收到 WebSocket 告警事件：后端已先落库再推送，这里只做「防抖重新拉取」，
   * 保证抽屉里的内容、未读角标与后端完全一致（不做前端本地拼接）。
   */
  function onRealtimeNotify(): void {
    if (reloadTimer) clearTimeout(reloadTimer);
    reloadTimer = setTimeout(() => {
      reloadTimer = null;
      void load();
    }, 400);
  }

  /** 切换团队后范围变化，需要重拉（与布局的团队下拉联动） */
  watch(
    () => auth.teamId,
    () => {
      if (loaded.value) void load();
      else void refreshUnread();
    },
  );

  return {
    list,
    total,
    unread,
    stats,
    loading,
    loaded,
    status,
    level,
    category,
    keyword,
    hasUnread,
    unreadDanger,
    load,
    refreshUnread,
    refreshStats,
    markRead,
    markAllRead,
    remove,
    clearRead,
    setStatus,
    setFilter,
    onRealtimeNotify,
  };
});
