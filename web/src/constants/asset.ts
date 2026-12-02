/** 素材类型与来源的展示常量，与后端 assets 表的 type / source 枚举一致。 */

export const ASSET_TYPE_OPTIONS = [
  { label: '全部类型', value: '' },
  { label: '图片', value: 'image' },
  { label: '视频', value: 'video' },
  { label: '音频', value: 'audio' },
  { label: '文档', value: 'doc' },
];

export const ASSET_SOURCE_OPTIONS = [
  { label: '全部来源', value: '' },
  { label: 'AI 生成', value: 'ai' },
  { label: '人工上传', value: 'upload' },
];

export const ADAPT_PLATFORMS = [
  { label: '抖音', value: 'douyin' },
  { label: '小红书', value: 'xiaohongshu' },
  { label: 'B站', value: 'bilibili' },
  { label: '快手', value: 'kuaishou' },
  { label: '视频号 / 公众号', value: 'wechat' },
];

export const RATIO_OPTIONS = [
  { label: '9:16 竖版', value: '9:16' },
  { label: '1:1 方版', value: '1:1' },
  { label: '16:9 横版', value: '16:9' },
  { label: '3:4 图文', value: '3:4' },
];

export function assetTypeLabel(v: string): string {
  return ASSET_TYPE_OPTIONS.find((o) => o.value === v)?.label || v || '—';
}

export function assetTypeColor(v: string): string {
  return { image: 'brand', video: 'warning', audio: 'success', doc: 'neutral' }[v] || 'neutral';
}

export function assetSourceLabel(v: string): string {
  return { ai: 'AI 生成', upload: '人工上传' }[v] || v || '—';
}

export function assetSourceColor(v: string): string {
  return v === 'ai' ? 'brand' : 'neutral';
}

/** 字节数 → 可读体积 */
export function formatSize(bytes: number): string {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i += 1;
  }
  return `${n.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

/** 是否为可预览的类型 */
export function previewable(row: any): 'image' | 'video' | 'audio' | null {
  if (row?.type === 'image') return 'image';
  if (row?.type === 'video') return 'video';
  if (row?.type === 'audio') return 'audio';
  return null;
}
