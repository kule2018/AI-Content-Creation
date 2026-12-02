import http from './http';
import { mock } from './mock';
import { USE_MOCK } from './config';

/** AI 模型配置相关接口（/api/ai/*） */
export const aiApi = {
  listProviders: async () => (USE_MOCK ? mock.listProviders() : http.get('/ai/providers')),
  createProvider: async (dto: any) => (USE_MOCK ? mock.createProvider(dto) : http.post('/ai/providers', dto)),
  updateProvider: async (id: number, dto: any) =>
    USE_MOCK ? mock.updateProvider(id, dto) : http.patch(`/ai/providers/${id}`, dto),
  removeProvider: async (id: number) => (USE_MOCK ? mock.removeProvider(id) : http.delete(`/ai/providers/${id}`)),
  testProvider: async (id: number) => (USE_MOCK ? mock.testProvider(id) : http.post(`/ai/providers/${id}/test`)),

  listModels: async (params: any) => (USE_MOCK ? mock.listModels(params) : http.get('/ai/models', { params })),
  createModel: async (dto: any) => (USE_MOCK ? mock.createModel(dto) : http.post('/ai/models', dto)),
  updateModel: async (id: number, dto: any) =>
    USE_MOCK ? mock.updateModel(id, dto) : http.patch(`/ai/models/${id}`, dto),
  removeModel: async (id: number) => (USE_MOCK ? mock.removeModel(id) : http.delete(`/ai/models/${id}`)),
  testModel: async (id: number) => (USE_MOCK ? mock.testModel(id) : http.post(`/ai/models/${id}/test`)),

  invoke: async (dto: any) => (USE_MOCK ? mock.invoke(dto) : http.post('/ai/invoke', dto)),

  /** 用量汇总（按天 / 模型 / 场景） */
  usageSummary: async (params: any = {}) =>
    USE_MOCK ? mock.aiUsageSummary(params) : http.get('/ai/usage/summary', { params }),
  /** 调用明细 */
  usageList: async (params: any = {}) => (USE_MOCK ? mock.aiUsageList(params) : http.get('/ai/usage', { params })),
  /** 月度成本预算状态 */
  usageBudget: async (params: any = {}) =>
    USE_MOCK ? mock.aiUsageBudget(params?.teamId) : http.get('/ai/usage/budget', { params }),

  /* ---------- 多模态生成 ---------- */
  /** 文生图 */
  generateImage: async (dto: any) => (USE_MOCK ? mock.aiGenerateImage(dto) : http.post('/ai/images', dto)),
  /** 图生图 */
  editImage: async (dto: any) => (USE_MOCK ? mock.aiEditImage(dto) : http.post('/ai/images/edit', dto)),
  /** 图片生成历史 */
  imageHistory: async (params: any = {}) =>
    USE_MOCK ? mock.aiImageHistory(params) : http.get('/ai/images/history', { params }),
  /** 删除一条图片生成历史 */
  removeImageGeneration: async (id: number) =>
    USE_MOCK ? mock.aiRemoveImageGeneration(id) : http.delete(`/ai/images/history/${id}`),
  /** 文生视频 / 图生视频 */
  generateVideo: async (dto: any) => (USE_MOCK ? mock.aiGenerateVideo(dto) : http.post('/ai/videos', dto)),
  /** 语音合成 */
  tts: async (dto: any) => (USE_MOCK ? mock.aiTts(dto) : http.post('/ai/tts', dto)),
};
