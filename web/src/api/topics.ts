import http from './http';
import { mock } from './mock';
import { USE_MOCK } from './config';

/** 选题库接口（/api/topics/*） */
export const topicsApi = {
  list: async (params: any) => (USE_MOCK ? mock.topicsList(params) : http.get('/topics', { params })),
  detail: async (id: number) => (USE_MOCK ? mock.topicDetail(id) : http.get(`/topics/${id}`)),
  create: async (dto: any) => (USE_MOCK ? mock.topicCreate(dto) : http.post('/topics', dto)),
  update: async (id: number, dto: any) => (USE_MOCK ? mock.topicUpdate(id, dto) : http.patch(`/topics/${id}`, dto)),
  remove: async (id: number) => (USE_MOCK ? mock.topicRemove(id) : http.delete(`/topics/${id}`)),
  importHot: async (dto: any) => (USE_MOCK ? mock.topicsImport(dto) : http.post('/topics/import', dto)),
  hot: async (params: any) => (USE_MOCK ? mock.topicsHot(params) : http.get('/topics/hot', { params })),
  adopt: async (id: number, dto?: any) => (USE_MOCK ? mock.topicAdopt(id, dto) : http.post(`/topics/${id}/adopt`, dto || {})),
};
