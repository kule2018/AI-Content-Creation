import http from './http';
import { mock } from './mock';
import { USE_MOCK } from './config';

/** 平台配置（发布器注册表视图 + 自定义平台管理）：/api/platforms */
export const platformsApi = {
  list: async () => (USE_MOCK ? mock.listPlatforms() : http.get('/platforms')),
  create: async (dto: any) => (USE_MOCK ? mock.createPlatform(dto) : http.post('/platforms', dto)),
  update: async (code: string, dto: any) =>
    USE_MOCK ? mock.updatePlatform(code, dto) : http.patch(`/platforms/${code}`, dto),
  remove: async (code: string) => (USE_MOCK ? mock.deletePlatform(code) : http.delete(`/platforms/${code}`)),
  /** 内置平台的开放平台应用配置（appSecret 脱敏） */
  listApps: async (): Promise<any[]> => (USE_MOCK ? mock.listPlatformApps() : http.get('/platforms/apps')),
  /** 保存应用配置（appSecret 传空表示保持原值，服务端加密落库） */
  saveApp: async (platform: string, dto: any) =>
    USE_MOCK ? mock.savePlatformApp(platform, dto) : http.put(`/platforms/apps/${platform}`, dto),
  /** 自定义平台：从评论拉取接口采集评论（按账号入库，去重） */
  pullComments: async (code: string, dto: { accountId?: number } = {}) =>
    USE_MOCK ? mock.pullComments(code, dto) : http.post(`/platforms/${code}/pull-comments`, dto),
  /** 自定义平台：从私信拉取接口收件（按账号入库，去重） */
  pullDMs: async (code: string, dto: { accountId?: number } = {}) =>
    USE_MOCK ? mock.pullDMs(code, dto) : http.post(`/platforms/${code}/pull-dms`, dto),
};
