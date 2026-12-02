import http from './http';
import { mock } from './mock';
import { USE_MOCK } from './config';

/** 系统设置接口（/api/settings/*） */
export const settingsApi = {
  getStoragePolicy: async () => (USE_MOCK ? mock.storagePolicy() : http.get('/settings/storage')),
  saveStoragePolicy: async (dto: any) => (USE_MOCK ? mock.saveStoragePolicy(dto) : http.put('/settings/storage', dto)),
  /** 冷存储概览：分层计数 / 总容量 / 最近一次执行结果 */
  storageStats: async () => (USE_MOCK ? mock.storageStats() : http.get('/assets/storage/stats')),
  /** 立即执行冷存储与版本清理策略 */
  applyStoragePolicy: async () => (USE_MOCK ? mock.applyStoragePolicy() : http.post('/assets/storage/apply')),
  /** AI 配额与月度成本预算 */
  getAiQuota: async (params: any = {}) => (USE_MOCK ? mock.aiQuota(params?.teamId) : http.get('/settings/ai-quota', { params })),
  saveAiQuota: async (dto: any) => (USE_MOCK ? mock.saveAiQuota(dto) : http.put('/settings/ai-quota', dto)),
};
