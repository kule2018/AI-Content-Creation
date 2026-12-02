import http from './http';
import { mock } from './mock';
import { USE_MOCK } from './config';

/** 数据复盘接口（/api/analytics/*） */
export const analyticsApi = {
  overview: async (teamId?: number) =>
    USE_MOCK ? mock.analyticsOverview() : http.get('/analytics/overview', { params: { teamId } }),
  trend: async (range = 30, teamId?: number) =>
    USE_MOCK ? mock.analyticsTrend(range) : http.get('/analytics/trend', { params: { range, teamId } }),
  byAccount: async (range = 30, teamId?: number) =>
    USE_MOCK ? mock.analyticsByAccount(range) : http.get('/analytics/by-account', { params: { range, teamId } }),
  exportAnalytics: async (format: 'csv' | 'json' = 'csv') => {
    if (USE_MOCK) return mock.analyticsExport(format);
    // 后端直接返回文件流（Blob），拦截器已剥离响应壳，这里拿到的就是 Blob 本身
    return http.get(`/analytics/export?format=${format}`, { responseType: 'blob' });
  },
  attribution: async (teamId?: number) =>
    USE_MOCK ? mock.analyticsAttribution() : http.get('/analytics/attribution', { params: { teamId } }),
  /** 内容数据回流：按内容聚合发布结果（播放/互动/线索 + 选题维度） */
  contentPerformance: async (days = 30, teamId?: number) =>
    USE_MOCK ? mock.analyticsContentPerformance(days) : http.get('/analytics/content-performance', { params: { days, teamId } }),
  /** 多平台版本效果复盘：版本 vs 原稿的发布量 / 覆盖率 / 互动率 */
  variantPerformance: async (days = 30, teamId?: number) =>
    USE_MOCK ? mock.analyticsVariantPerformance(days) : http.get('/analytics/variant-performance', { params: { days, teamId } }),
  /** 内容数据回流导出（CSV / JSON） */
  contentPerformanceExport: async (format: 'csv' | 'json' = 'csv', days = 30, teamId?: number) => {
    if (USE_MOCK) return mock.analyticsContentPerformanceExport(format, days);
    return http.get('/analytics/content-performance/export', { params: { format, days, teamId }, responseType: 'blob' });
  },
};
