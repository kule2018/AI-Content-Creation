import http from './http';
import { mock } from './mock';
import { USE_MOCK } from './config';

/** 素材中心接口（/api/assets/*） */
export const assetsApi = {
  list: async (params: any) => (USE_MOCK ? mock.listAssets(params) : http.get('/assets', { params })),
  detail: async (id: number) => {
    if (USE_MOCK) {
      const res: any = await mock.listAssets({ page: 1, pageSize: 1000 });
      return (res.list || []).find((a: any) => Number(a.id) === Number(id)) || null;
    }
    return http.get(`/assets/${id}`);
  },
  overview: async () => (USE_MOCK ? mock.overviewAssets() : http.get('/assets/overview')),
  upload: async (file: File, meta: any = {}) => {
    if (USE_MOCK) return mock.uploadAsset({ name: file.name, size: file.size, type: file.type }, meta, file);
    const fd = new FormData();
    fd.append('file', file);
    Object.entries(meta).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') fd.append(k, String(v));
    });
    return http.post('/assets/upload', fd);
  },
  update: async (id: number, dto: any) => (USE_MOCK ? mock.updateAsset(id, dto) : http.patch(`/assets/${id}`, dto)),
  softDelete: async (id: number) => (USE_MOCK ? mock.softDeleteAsset(id) : http.delete(`/assets/${id}`)),
  restore: async (id: number) => (USE_MOCK ? mock.restoreAsset(id) : http.post(`/assets/${id}/restore`)),
  purge: async (id: number) => (USE_MOCK ? mock.purgeAsset(id) : http.delete(`/assets/${id}/purge`)),
  /** 批量移入回收站 / 恢复 / 彻底删除（带成功失败明细） */
  batchSoftDelete: async (ids: number[]) => (USE_MOCK ? mock.batchSoftDeleteAssets(ids) : http.post('/assets/batch/soft-delete', { ids })),
  batchRestore: async (ids: number[]) => (USE_MOCK ? mock.batchRestoreAssets(ids) : http.post('/assets/batch/restore', { ids })),
  batchPurge: async (ids: number[]) => (USE_MOCK ? mock.batchPurgeAssets(ids) : http.post('/assets/batch/purge', { ids })),
  adapt: async (id: number, dto: any) => (USE_MOCK ? mock.adaptAsset(id, dto) : http.post(`/assets/${id}/adapt`, dto)),
  versions: async (id: number) => (USE_MOCK ? mock.listAssetVersions(id) : http.get(`/assets/${id}/versions`)),
  addVersion: async (id: number, file: File, note: string) => {
    if (USE_MOCK) return mock.addAssetVersion(id, { name: file.name, size: file.size }, note);
    const fd = new FormData();
    fd.append('file', file);
    fd.append('changeNote', note || '');
    return http.post(`/assets/${id}/versions`, fd);
  },
  rollback: async (id: number, versionId: number) =>
    USE_MOCK ? mock.rollbackAsset(id, versionId) : http.post(`/assets/${id}/rollback`, { versionId }),

  /** 图片多尺寸派生 */
  derive: async (id: number, sizes: string[]) =>
    USE_MOCK ? mock.deriveAsset(id, sizes) : http.post(`/assets/${id}/derive`, { sizes }),
  /** 视频转码 */
  transcode: async (id: number, dto: any) =>
    USE_MOCK ? mock.transcodeAsset(id, dto) : http.post(`/assets/${id}/transcode`, dto),
  /** 模板海报 */
  poster: async (id: number, dto: any) =>
    USE_MOCK ? mock.posterAsset(id, dto) : http.post(`/assets/${id}/poster`, dto),
};

/** 原始文件地址：演示模式用本地 blob URL，真实模式走后端流式接口 */
export function assetRawUrl(row: any): string {
  if (USE_MOCK) return row?.previewUrl || '';
  return `/api/assets/${row?.id}/raw`;
}
