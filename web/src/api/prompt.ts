import http from './http';
import { mock } from './mock';
import { USE_MOCK } from './config';

/** Prompt 模板接口（/api/prompts/*） */
export const promptApi = {
  list: async (params: any) => (USE_MOCK ? mock.listPrompts(params) : http.get('/prompts', { params })),
  detail: async (id: number) => (USE_MOCK ? mock.detailPrompt(id) : http.get(`/prompts/${id}`)),
  create: async (dto: any) => (USE_MOCK ? mock.createPrompt(dto) : http.post('/prompts', dto)),
  update: async (id: number, dto: any) => (USE_MOCK ? mock.updatePrompt(id, dto) : http.patch(`/prompts/${id}`, dto)),
  remove: async (id: number) => (USE_MOCK ? mock.removePrompt(id) : http.delete(`/prompts/${id}`)),
  render: async (dto: any) => (USE_MOCK ? mock.renderPrompt(dto) : http.post('/prompts/render', dto)),
  test: async (dto: any) => (USE_MOCK ? mock.testPrompt(dto) : http.post('/prompts/test', dto)),
  rollback: async (id: number, versionId: number) =>
    USE_MOCK ? mock.rollbackPrompt(id, versionId) : http.post(`/prompts/${id}/rollback`, { versionId }),
};
