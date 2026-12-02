import http from './http';
import { mock } from './mock';
import { USE_MOCK } from './config';

/** 运维监控与限流策略（/api/monitoring/*、/api/rate-policies/*） */
export const monitoringApi = {
  overview: async () => (USE_MOCK ? mock.monitoringOverview() : http.get('/monitoring/overview')),
  workers: async () => (USE_MOCK ? mock.listWorkers() : http.get('/monitoring/workers')),
  listPolicies: async () => (USE_MOCK ? mock.listRatePolicies() : http.get('/rate-policies')),
  createPolicy: async (dto: any) => (USE_MOCK ? mock.createRatePolicy(dto) : http.post('/rate-policies', dto)),
  updatePolicy: async (id: number, dto: any) =>
    USE_MOCK ? mock.updateRatePolicy(id, dto) : http.patch(`/rate-policies/${id}`, dto),
  removePolicy: async (id: number) => (USE_MOCK ? mock.removeRatePolicy(id) : http.delete(`/rate-policies/${id}`)),
};
