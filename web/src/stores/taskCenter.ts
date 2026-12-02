import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import { taskCenterApi, type TaskCenterGroup, type TaskCenterSummary } from '@/api/taskCenter';

const EMPTY_COUNTS = { publishing: 0, review: 0, failed: 0, total: 0 };

/**
 * 任务中心仓库：数据全部来自后端 /api/tasks/center。
 *
 * 之前抽屉在 Socket.IO 未连上时回落到写死的演示任务，现在改为接口优先：
 * 打开抽屉立即拉一次，之后按 15s 轮询；实时网关推送到达时也会触发一次刷新。
 */
export const useTaskCenterStore = defineStore('taskCenter', () => {
  const groups = ref<TaskCenterGroup[]>([]);
  const counts = ref<Record<string, number>>({ ...EMPTY_COUNTS });
  const updatedAt = ref('');
  const loading = ref(false);
  const error = ref('');

  let timer: ReturnType<typeof setInterval> | null = null;

  async function load(limit = 5): Promise<void> {
    loading.value = true;
    try {
      const data: TaskCenterSummary = await taskCenterApi.get(limit);
      groups.value = data?.groups || [];
      counts.value = { ...EMPTY_COUNTS, ...(data?.counts || {}) };
      updatedAt.value = data?.updatedAt || '';
      error.value = '';
    } catch (e: any) {
      error.value = e?.message || '任务中心数据加载失败';
    } finally {
      loading.value = false;
    }
  }

  /** 抽屉打开时开启轮询（默认 15s），关闭即停，避免后台空转 */
  function startPolling(ms = 15_000): void {
    stopPolling();
    timer = setInterval(() => void load(), ms);
  }

  function stopPolling(): void {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  /** 顶栏角标：发布中 + 待审核 + 失败待处理 */
  const badge = computed(() => counts.value.total || 0);

  return { groups, counts, updatedAt, loading, error, badge, load, startPolling, stopPolling };
});
