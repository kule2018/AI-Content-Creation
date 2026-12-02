import http from './http';
import { mock } from './mock';
import { USE_MOCK } from './config';

/** 全局搜索 / 统一标签接口（/api/search/*） */
export const searchApi = {
  /** 跨素材 / 内容 / 选题统一检索 */
  search: async (params: {
    q?: string;
    tag?: string;
    type?: 'asset' | 'content' | 'topic';
    teamId?: number;
    limit?: number;
    page?: number;
  } = {}) => (USE_MOCK ? mock.globalSearch(params) : http.get('/search', { params })),
  /** 统一标签云（按类型聚合） */
  tags: async (teamId?: number) =>
    USE_MOCK ? mock.globalTags(teamId) : http.get('/search/tags', { params: { teamId } }),
};
