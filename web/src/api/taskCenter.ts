import http from './http';
import { mock } from './mock';
import { USE_MOCK } from './config';

/** 任务中心条目（与后端 task-center.service.ts 对齐） */
export interface TaskCenterItem {
  kind: 'publish' | 'content';
  id: number;
  title: string;
  platform?: string | null;
  accountId?: number | null;
  status: string;
  errorCode?: string | null;
  errorMessage?: string | null;
  at: string;
}

export interface TaskCenterGroup {
  key: 'publishing' | 'review' | 'failed';
  title: string;
  color: string;
  path: string;
  total: number;
  items: TaskCenterItem[];
}

export interface TaskCenterSummary {
  groups: TaskCenterGroup[];
  counts: { publishing: number; review: number; failed: number; total: number };
  updatedAt: string;
}

/**
 * 任务中心接口（/api/tasks/center）。
 * 一条请求返回「发布中 / 待审核 / 失败待处理」三组真实任务，替代原来的前端演示数据。
 */
export const taskCenterApi = {
  // 与其它接口一致地支持演示模式：否则 Mock 下顶栏任务中心会持续报错
  get: async (limit = 5): Promise<TaskCenterSummary> =>
    USE_MOCK ? (mock as any).taskCenter(limit) : http.get('/tasks/center', { params: { limit } }),
};
