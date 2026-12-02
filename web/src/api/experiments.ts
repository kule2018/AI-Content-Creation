import http from './http';
import { mock } from './mock';
import { USE_MOCK } from './config';

/** AB 实验 / 获客对比接口（/api/experiments/*） */
export const experimentsApi = {
  list: async (params: any) =>
    USE_MOCK ? mock.experimentsList(params) : http.get('/experiments', { params }),
  detail: async (id: number) => (USE_MOCK ? mock.experimentDetail(id) : http.get(`/experiments/${id}`)),
  create: async (dto: any) => (USE_MOCK ? mock.experimentCreate(dto) : http.post('/experiments', dto)),
  update: async (id: number, dto: any) => (USE_MOCK ? mock.experimentUpdate(id, dto) : http.put(`/experiments/${id}`, dto)),
  remove: async (id: number) => (USE_MOCK ? mock.experimentRemove(id) : http.delete(`/experiments/${id}`)),
  track: async (id: number, dto: any) =>
    USE_MOCK ? mock.experimentTrack(id, dto) : http.post(`/experiments/${id}/track`, dto),
  metrics: async (id: number) => (USE_MOCK ? mock.experimentMetrics(id) : http.get(`/experiments/${id}/metrics`)),
  acquisition: async (id: number) =>
    USE_MOCK ? mock.experimentAcquisition(id) : http.get(`/experiments/${id}/acquisition`),
};
