import http from './http';
import { mock } from './mock';
import { USE_MOCK } from './config';

/** 矩阵账号接口（/api/accounts/*） */
export const accountsApi = {
  list: async (params: any) => (USE_MOCK ? mock.listAccounts(params) : http.get('/accounts', { params })),
  detail: async (id: number) => (USE_MOCK ? mock.detailAccount(id) : http.get(`/accounts/${id}`)),
  create: async (dto: any) => (USE_MOCK ? mock.createAccount(dto) : http.post('/accounts', dto)),
  update: async (id: number, dto: any) =>
    USE_MOCK ? mock.updateAccount(id, dto) : http.patch(`/accounts/${id}`, dto),
  remove: async (id: number) => (USE_MOCK ? mock.removeAccount(id) : http.delete(`/accounts/${id}`)),
  /** 批量删除矩阵账号（单条失败返回明细，不影响其余） */
  batchRemove: async (ids: number[]) => (USE_MOCK ? mock.batchRemoveAccounts(ids) : http.post('/accounts/batch', { ids })),
  check: async (id: number) => (USE_MOCK ? mock.checkAccount(id) : http.post(`/accounts/${id}/check`)),
  rotate: async (id: number, dto: any) =>
    USE_MOCK ? mock.rotateAccount(id, dto) : http.post(`/accounts/${id}/rotate`, dto),
  health: async () => (USE_MOCK ? mock.healthOverview() : http.get('/accounts/health')),
  /** 发起 OAuth 授权：返回平台授权地址（需先在平台配置填 appId / appSecret） */
  oauthStart: async (id: number) =>
    USE_MOCK ? mock.oauthStartAccount(id) : http.post(`/accounts/${id}/oauth/start`),
  /** 手动绑定：没有公网回调地址时，把授权码贴回来完成绑定 */
  oauthExchange: async (id: number, code: string) =>
    USE_MOCK ? mock.oauthExchangeAccount(id, code) : http.post(`/accounts/${id}/oauth/exchange`, { code }),
};
