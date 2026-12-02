import http from './http';
import { mock } from './mock';
import { USE_MOCK } from './config';

/** 已发布内容的数据快照（与后端 publish_metrics 对齐） */
export interface PublishMetric {
  id: number;
  taskId: number;
  teamId: number | null;
  contentId: number | null;
  accountId: number;
  platform: string;
  platformPostId: string | null;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  collects: number;
  followers: number;
  fetchedAt: string | Date | null;
  updatedAt: string | Date;
  /** 列表补充字段 */
  title?: string;
  stale?: boolean;
}

export interface MetricSummary {
  days: number;
  items: number;
  totals: { views: number; likes: number; comments: number; shares: number; collects: number; interactions: number };
  engagementRate: number;
  byPlatform: { platform: string; items: number; views: number; likes: number; comments: number; shares: number; collects: number }[];
  latestFetchedAt: string | Date | null;
}

export interface SyncResult {
  total: number;
  success: number;
  failed: number;
  failures: { taskId: number; platform: string; errorCode?: string; reason: string }[];
  syncedAt: string | Date;
}

/** 数据回填接口（/api/metrics/*） */
export const metricsApi = {
  summary: async (params: { days?: number; teamId?: number } = {}): Promise<MetricSummary> =>
    USE_MOCK ? mock.metricSummary(params) : http.get('/metrics/summary', { params }),

  list: async (params: any = {}): Promise<{ list: PublishMetric[]; total: number }> =>
    USE_MOCK ? mock.listMetrics(params) : http.get('/metrics', { params }),

  byTask: async (taskId: number): Promise<PublishMetric> =>
    USE_MOCK ? mock.metricByTask(taskId) : http.get(`/metrics/task/${taskId}`),

  /** 触发回填：后端逐任务调用平台数据接口 */
  sync: async (dto: { taskIds?: number[]; days?: number; limit?: number; teamId?: number } = {}): Promise<SyncResult> =>
    USE_MOCK ? mock.syncMetrics(dto) : http.post('/metrics/sync', dto),
};
