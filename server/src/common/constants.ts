/** 平台展示元数据（前后端通用，后端用于聚合标签） */
export const PLATFORM_LABELS: Record<string, string> = {
  douyin: '抖音',
  xiaohongshu: '小红书',
  bilibili: 'B站',
  kuaishou: '快手',
  wechat: '微信',
  weibo: '微博',
};

export function platformLabel(platform?: string): string {
  if (!platform) return '未知';
  return PLATFORM_LABELS[platform] || platform;
}
