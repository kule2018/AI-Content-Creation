import http from './http';
import { mock } from './mock';
import { USE_MOCK } from './config';

/** MCP 服务接口（/api/mcp/*） */
export const mcpApi = {
  listServers: async () => (USE_MOCK ? mock.listServers() : http.get('/mcp/servers')),
  createServer: async (dto: any) => (USE_MOCK ? mock.createServer(dto) : http.post('/mcp/servers', dto)),
  updateServer: async (id: number, dto: any) =>
    USE_MOCK ? mock.updateServer(id, dto) : http.patch(`/mcp/servers/${id}`, dto),
  removeServer: async (id: number) => (USE_MOCK ? mock.removeServer(id) : http.delete(`/mcp/servers/${id}`)),
  connect: async (id: number) => (USE_MOCK ? mock.connectServer(id) : http.post(`/mcp/servers/${id}/connect`)),
  disconnect: async (id: number) =>
    USE_MOCK ? mock.disconnectServer(id) : http.post(`/mcp/servers/${id}/disconnect`),
  listTools: async (serverId: number) =>
    USE_MOCK ? mock.listTools(serverId) : http.get(`/mcp/servers/${serverId}/tools`),
  callTool: async (dto: any) => (USE_MOCK ? mock.callTool(dto) : http.post('/mcp/tools/call', dto)),
};
