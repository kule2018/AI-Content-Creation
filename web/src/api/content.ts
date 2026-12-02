import http from './http';
import { mock } from './mock';
import { USE_MOCK } from './config';

/** 创作台与审核接口（/api/contents/*） */
export const contentApi = {
  list: async (params: any) => (USE_MOCK ? mock.listContents(params) : http.get('/contents', { params })),
  detail: async (id: number) => (USE_MOCK ? mock.detailContent(id) : http.get(`/contents/${id}`)),
  create: async (dto: any) => (USE_MOCK ? mock.createContent(dto) : http.post('/contents', dto)),
  update: async (id: number, dto: any) => (USE_MOCK ? mock.updateContent(id, dto) : http.patch(`/contents/${id}`, dto)),
  generate: async (dto: any) => (USE_MOCK ? mock.generateContent(dto) : http.post('/contents/generate', dto)),
  /** 主题一键成稿：正文 + 3 个候选标题 + 标签 + 配图建议 */
  autoDraft: async (dto: any) => (USE_MOCK ? mock.autoDraft(dto) : http.post('/contents/auto-draft', dto)),
  /** 对话式改稿：润色 / 扩写 / 缩写 / 自定义指令 */
  revise: async (id: number, dto: any) =>
    USE_MOCK ? mock.reviseContent(id, dto) : http.post(`/contents/${id}/revise`, dto),
  /** 自动配图：按标签 / 标题检索素材库 */
  suggestAssets: async (dto: any) =>
    USE_MOCK ? mock.suggestAssets(dto) : http.post('/contents/asset-suggestions', dto),
  /** AI 配图：按内容标题/主题生成封面图并挂到内容 */
  aiCover: async (id: number, dto: any = {}) =>
    USE_MOCK ? mock.aiCoverContent(id, dto) : http.post(`/contents/${id}/ai-cover`, dto),
  review: async (id: number, dto: any) =>
    USE_MOCK ? mock.reviewContent(id, dto) : http.post(`/contents/${id}/review`, dto),
  /** 删除内容（软删，列表默认不可见） */
  remove: async (id: number) => (USE_MOCK ? mock.removeContent(id) : http.delete(`/contents/${id}`)),
  /** 批量删除内容 */
  batchRemove: async (ids: number[]) => (USE_MOCK ? mock.batchRemoveContents(ids) : http.post('/contents/batch', { ids })),
  /** 回收站恢复（仅已软删内容，恢复为草稿） */
  restore: async (id: number) => (USE_MOCK ? mock.restoreContent(id) : http.post(`/contents/${id}/restore`)),
  /** 彻底删除（仅回收站内内容，不可撤销） */
  purge: async (id: number) => (USE_MOCK ? mock.purgeContent(id) : http.delete(`/contents/${id}/permanent`)),
  /** 批量恢复 */
  batchRestore: async (ids: number[]) =>
    USE_MOCK ? mock.batchRestoreContents(ids) : http.post('/contents/batch/restore', { ids }),
  /** 批量彻底删除 */
  batchPurge: async (ids: number[]) =>
    USE_MOCK ? mock.batchPurgeContents(ids) : http.post('/contents/batch/purge', { ids }),
  listGenerations: async (params: any) =>
    USE_MOCK ? mock.listGenerations(params) : http.get('/contents/generations', { params }),
  createGeneration: async (dto: any) =>
    USE_MOCK ? mock.createGeneration(dto) : http.post('/contents/generations', dto),
  /** 重试失败 / 中断的生成任务（终态任务不会被队列自动重投） */
  retryGeneration: async (id: number) =>
    USE_MOCK ? mock.retryGeneration(id) : http.post(`/contents/generations/${id}/retry`),
  /** 渲染能力探针：ffmpeg / 数字人 / 混剪 / TTS 是否可用 */
  renderCapabilities: async () =>
    USE_MOCK ? mock.renderCapabilities() : http.get('/contents/render/capabilities'),
  /** 即时混剪：同步渲染并登记为素材（异步批量走 createGeneration type=mixcut） */
  renderMixCut: async (dto: any) =>
    USE_MOCK ? mock.renderMixCut(dto) : http.post('/contents/render/mixcut', dto),
  /** 内容排期日历：返回 { 'YYYY-MM-DD': [...], unscheduled: [...] } */
  calendar: async (month?: string) =>
    USE_MOCK ? mock.contentCalendar(month) : http.get('/contents/calendar', { params: { month } }),
  /** 档期冲突聚合：返回 { month, items: [...], days: { 'YYYY-MM-DD': { level, count } } } */
  conflicts: async (month?: string) =>
    USE_MOCK ? mock.contentConflicts(month) : http.get('/contents/conflicts', { params: { month } }),
  /** 多平台差异化版本：源内容 + 已有版本 + 平台规则 */
  listVariants: async (id: number) =>
    USE_MOCK ? mock.listVariants(id) : http.get(`/contents/${id}/variants`),
  /** 按目标平台批量 AI 改写（逐平台返回成功 / 跳过 / 失败明细） */
  generateVariants: async (id: number, dto: any) =>
    USE_MOCK ? mock.generateVariants(id, dto) : http.post(`/contents/${id}/variants/generate`, dto),
  /** 人工修订单个平台版本（保留 AI 原稿） */
  saveVariant: async (id: number, platform: string, dto: any) =>
    USE_MOCK ? mock.saveVariant(id, platform, dto) : http.patch(`/contents/${id}/variants/${platform}`, dto),
  /** 移除单个平台版本（此后该平台发布回退原稿） */
  removeVariant: async (id: number, platform: string) =>
    USE_MOCK ? mock.removeVariant(id, platform) : http.delete(`/contents/${id}/variants/${platform}`),
  /** 内容版本历史：列表（按类型筛选） */
  listVersions: async (id: number, params?: any) =>
    USE_MOCK ? mock.listContentVersions(id, params) : http.get(`/contents/${id}/versions`, { params }),
  /** 内容版本历史：单条详情 */
  getVersion: async (id: number, vid: number) =>
    USE_MOCK ? mock.getContentVersion(id, vid) : http.get(`/contents/${id}/versions/${vid}`),
  /** 内容版本历史：恢复到当前内容 */
  restoreVersion: async (id: number, vid: number) =>
    USE_MOCK ? mock.restoreContentVersion(id, vid) : http.post(`/contents/${id}/versions/${vid}/restore`),
  /** 内容版本历史：删除某条快照 */
  deleteVersion: async (id: number, vid: number) =>
    USE_MOCK ? mock.deleteContentVersion(id, vid) : http.delete(`/contents/${id}/versions/${vid}`),
};

/** 版本快照类型 → 语义色 / 文案（与后端 snapshotType 对齐） */
export const VERSION_TYPE_META: Record<string, { label: string; color: string }> = {
  create: { label: '创建', color: 'brand' },
  generate: { label: 'AI 生成', color: 'deep' },
  edit: { label: '人工改稿', color: 'warning' },
  approved: { label: '审核通过', color: 'success' },
  restore: { label: '版本回退', color: 'neutral' },
};

export function versionTypeLabel(v: string): string {
  return VERSION_TYPE_META[v]?.label || v || '—';
}

export function versionTypeColor(v: string): string {
  return VERSION_TYPE_META[v]?.color || 'neutral';
}

/** 审核状态 → 语义色 / 文案 */
export const REVIEW_STATUS_META: Record<string, { label: string; color: string }> = {
  draft: { label: '草稿', color: 'neutral' },
  pending: { label: '待审核', color: 'warning' },
  approved: { label: '已通过', color: 'success' },
  rejected: { label: '已驳回', color: 'danger' },
  deleted: { label: '已删除', color: 'danger' },
};

export function reviewStatusLabel(v: string): string {
  return REVIEW_STATUS_META[v]?.label || v || '—';
}

export function reviewStatusColor(v: string): string {
  return REVIEW_STATUS_META[v]?.color || 'neutral';
}

/** 默认最低修改率（与后端 DEFAULT_MIN_EDIT_RATIO 一致） */
export const DEFAULT_MIN_EDIT_RATIO = 60;

/** 修改率是否达标 */
export function editRatioOk(ratio: number, min = DEFAULT_MIN_EDIT_RATIO): boolean {
  return ratio >= min;
}
