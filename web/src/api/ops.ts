import http from './http';
import { mock } from './mock';
import { USE_MOCK } from './config';

/** 内容生产协作台（/api/ops/tasks/*） */
export const opsApi = {
  list: async (params: any) => (USE_MOCK ? mock.listOpsTasks(params) : http.get('/ops/tasks', { params })),
  stats: async () => (USE_MOCK ? mock.opsStats() : http.get('/ops/tasks/stats')),
  create: async (dto: any) => (USE_MOCK ? mock.createOpsTask(dto) : http.post('/ops/tasks', dto)),
  update: async (id: number, dto: any) =>
    USE_MOCK ? mock.updateOpsTask(id, dto) : http.patch(`/ops/tasks/${id}`, dto),
  remove: async (id: number) => (USE_MOCK ? mock.removeOpsTask(id) : http.delete(`/ops/tasks/${id}`)),
  batchStatus: async (ids: number[], status: string) =>
    USE_MOCK ? mock.batchOpsStatus(ids, status) : http.post('/ops/tasks/batch/status', { ids, status }),
  /** AI 把一句运营目标拆成多条生产任务 */
  aiBreakdown: async (dto: any) =>
    USE_MOCK ? mock.aiBreakdownOps(dto) : http.post('/ops/tasks/ai-breakdown', dto),
};

export const OPS_STATUS_META: Record<string, { label: string; color: string }> = {
  todo: { label: '待办', color: 'neutral' },
  doing: { label: '进行中', color: 'brand' },
  review: { label: '待验收', color: 'warning' },
  done: { label: '已完成', color: 'success' },
};

export const OPS_TYPE_META: Record<string, { label: string; color: string }> = {
  topic: { label: '选题', color: 'brand' },
  content: { label: '创作', color: 'warning' },
  review: { label: '审核', color: 'success' },
  publish: { label: '发布', color: 'danger' },
  custom: { label: '自定义', color: 'neutral' },
};

export const OPS_PRIORITY_META: Record<string, { label: string; color: string }> = {
  low: { label: '低', color: 'neutral' },
  medium: { label: '中', color: 'brand' },
  high: { label: '高', color: 'danger' },
};

export const OPS_STATUS_FLOW = ['todo', 'doing', 'review', 'done'];

export function opsStatusLabel(v: string): string {
  return OPS_STATUS_META[v]?.label || v || '—';
}
export function opsTypeLabel(v: string): string {
  return OPS_TYPE_META[v]?.label || v || '—';
}
