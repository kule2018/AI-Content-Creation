import http from './http';
import { mock } from './mock';
import { USE_MOCK } from './config';

/** 合规接口（/api/compliance/*） */
export const complianceApi = {
  listWords: async () => (USE_MOCK ? mock.listSensitiveWords() : http.get('/compliance/sensitive-words')),
  createWord: async (dto: any) => (USE_MOCK ? mock.createSensitiveWord(dto) : http.post('/compliance/sensitive-words', dto)),
  updateWord: async (id: number, dto: any) =>
    USE_MOCK ? mock.updateSensitiveWord(id, dto) : http.put(`/compliance/sensitive-words/${id}`, dto),
  removeWord: async (id: number) =>
    USE_MOCK ? mock.removeSensitiveWord(id) : http.delete(`/compliance/sensitive-words/${id}`),
  /** 批量导入：每行 `词[,类别[,等级[,处置]]]` */
  bulkImportWords: async (dto: { words: string; level?: string; action?: string; category?: string }) =>
    USE_MOCK ? mock.bulkImportSensitiveWords(dto) : http.post('/compliance/sensitive-words/bulk', dto),
  /** 发布前文本预检：单条 text / 批量 texts */
  scan: async (dto: { text?: string; texts?: string[]; mask?: boolean }): Promise<any> =>
    USE_MOCK ? mock.scanCompliance(dto) : http.post('/compliance/scan', dto),

  listRules: async () => (USE_MOCK ? mock.listComplianceRules() : http.get('/compliance/rules')),
  createRule: async (dto: any) => (USE_MOCK ? mock.createComplianceRule(dto) : http.post('/compliance/rules', dto)),
  updateRule: async (id: number, dto: any) =>
    USE_MOCK ? mock.updateComplianceRule(id, dto) : http.put(`/compliance/rules/${id}`, dto),

  /** 公告源配置与最近同步结果（线上排障） */
  platformUpdatesStatus: async () =>
    USE_MOCK ? mock.platformUpdatesStatus() : http.get('/compliance/platform-updates/status'),
  listPlatformUpdates: async (platform?: string) =>
    USE_MOCK ? mock.listPlatformUpdates(platform) : http.get('/compliance/platform-updates', { params: { platform } }),
  refreshPlatformUpdates: async () =>
    USE_MOCK ? mock.refreshPlatformUpdates() : http.post('/compliance/platform-updates/refresh'),

  configGet: async (key: string) => (USE_MOCK ? mock.configGet(key) : http.get(`/compliance/config/${key}`)),
  configSet: async (key: string, value: any) =>
    USE_MOCK ? mock.configSet(key, value) : http.put(`/compliance/config/${key}`, { value }),
};
