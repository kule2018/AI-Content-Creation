import http from './http';
import { mock } from './mock';
import { USE_MOCK } from './config';

/** 开放 API 管理（/api/open-api/*）：密钥与 Webhook 配置 */
export const openApiManage = {
  listKeys: async (params: any = {}) =>
    USE_MOCK ? mock.openApiListKeys(params) : http.get('/open-api/keys', { params }),
  createKey: async (dto: any) =>
    USE_MOCK ? mock.openApiCreateKey(dto) : http.post('/open-api/keys', dto),
  revokeKey: async (id: number) =>
    USE_MOCK ? mock.openApiRevokeKey(id) : http.delete(`/open-api/keys/${id}`),

  listWebhooks: async (params: any = {}) =>
    USE_MOCK ? mock.openApiListWebhooks(params) : http.get('/open-api/webhooks', { params }),
  createWebhook: async (dto: any) =>
    USE_MOCK ? mock.openApiCreateWebhook(dto) : http.post('/open-api/webhooks', dto),
  removeWebhook: async (id: number) =>
    USE_MOCK ? mock.openApiRemoveWebhook(id) : http.delete(`/open-api/webhooks/${id}`),
  testWebhook: async (id: number) =>
    USE_MOCK ? mock.openApiTestWebhook(id) : http.post(`/open-api/webhooks/${id}/test`),
};

/** 开放端点说明（展示用） */
export const OPEN_ENDPOINTS = [
  { method: 'POST', path: '/api/open/leads', scope: 'lead:write', desc: '外部系统写入线索' },
  { method: 'GET', path: '/api/open/leads', scope: 'lead:read', desc: '查询线索列表' },
  { method: 'POST', path: '/api/open/contents', scope: 'content:write', desc: '写入内容' },
  { method: 'GET', path: '/api/open/contents', scope: 'content:read', desc: '查询内容列表' },
];
