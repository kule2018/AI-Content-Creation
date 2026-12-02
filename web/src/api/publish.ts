import http from './http';
import { mock } from './mock';
import { USE_MOCK } from './config';

/** 发布任务接口（/api/publish/*） */
export const publishApi = {
  list: async (params: any) => (USE_MOCK ? mock.listTasks(params) : http.get('/publish', { params })),
  detail: async (id: number) => (USE_MOCK ? mock.detailTask(id) : http.get(`/publish/${id}`)),
  stats: async () => (USE_MOCK ? mock.statsTasks() : http.get('/publish/stats')),
  rateLimits: async () => (USE_MOCK ? mock.rateLimits() : http.get('/publish/rate-limits')),
  create: async (dto: any) => (USE_MOCK ? mock.createTask(dto) : http.post('/publish', dto)),
  /** 内容库一键发布：一条内容 × 多个账号 */
  createFromContent: async (dto: {
    contentId: number;
    accountIds: number[];
    scheduledAt?: string;
    jitterMinutes?: number;
    maxRetry?: number;
    teamId?: number;
    /** 按账号所属平台使用多平台差异化版本 */
    usePlatformVariants?: boolean;
  }): Promise<{
    contentId: number;
    title: string;
    created: any[];
    skipped: { accountId: number; reason: string }[];
    variantSelections?: { accountId: number; platform: string; used: 'variant' | 'original'; reason?: string }[];
  }> => USE_MOCK ? mock.publishFromContent(dto) : http.post('/publish/from-content', dto),
  update: async (id: number, dto: any) => (USE_MOCK ? mock.updateTask(id, dto) : http.patch(`/publish/${id}`, dto)),
  retry: async (id: number) => (USE_MOCK ? mock.retryTask(id) : http.post(`/publish/${id}/retry`)),
  batchRetry: async (ids: number[]) => (USE_MOCK ? mock.batchRetry(ids) : http.post('/publish/retry', { ids })),
  cancel: async (id: number) => (USE_MOCK ? mock.cancelTask(id) : http.post(`/publish/${id}/cancel`)),
};

/** 任务状态 → 语义色 / 文案 */
export const TASK_STATUS_META: Record<string, { label: string; color: string }> = {
  draft: { label: '草稿', color: 'neutral' },
  scheduled: { label: '已排期', color: 'brand' },
  queued: { label: '队列中', color: 'brand' },
  active: { label: '发布中', color: 'warning' },
  completed: { label: '成功', color: 'success' },
  failed: { label: '失败（重试中）', color: 'warning' },
  manual: { label: '人工介入', color: 'danger' },
  cancelled: { label: '已取消', color: 'neutral' },
};

export function taskStatusLabel(v: string): string {
  return TASK_STATUS_META[v]?.label || v || '—';
}

export function taskStatusColor(v: string): string {
  return TASK_STATUS_META[v]?.color || 'neutral';
}
