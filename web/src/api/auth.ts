import http from './http';
import { mock, setCurrentRole } from './mock';
import { USE_MOCK } from './config';

/** 认证与组织接口（/api/auth/*、/api/audit） */
export const authApi = {
  login: async (dto: { email: string; password: string; roleCode?: string }) =>
    USE_MOCK ? mock.login(dto) : http.post('/auth/login', { email: dto.email, password: dto.password }),
  profile: async () => (USE_MOCK ? mock.profile() : http.get('/auth/profile')),
  listRoles: async () => (USE_MOCK ? mock.listRoles() : http.get('/auth/roles')),
  listTeams: async () => (USE_MOCK ? mock.listTeams() : http.get('/auth/teams')),
  listUsers: async () => (USE_MOCK ? mock.listUsers() : http.get('/auth/users')),
  createUser: async (dto: any) => (USE_MOCK ? mock.createUser(dto) : http.post('/auth/users', dto)),
  updateUser: async (id: number, dto: any) =>
    USE_MOCK ? mock.updateUser(id, dto) : http.patch(`/auth/users/${id}`, dto),
  listAudit: async (params: any) => (USE_MOCK ? mock.listAudit(params) : http.get('/audit', { params })),
  /** 审计日志导出（CSV / JSON，服务端按相同条件导出全部匹配行） */
  exportAudit: async (format: 'csv' | 'json' = 'csv', params: any = {}) =>
    USE_MOCK
      ? mock.auditExport(format, params)
      : http.get(`/audit/export?format=${format}`, { params, responseType: 'blob' }),
};

/** 演示模式下切换角色（仅影响本地权限表） */
export function setDemoRole(code: string): void {
  if (USE_MOCK) setCurrentRole(code);
}
