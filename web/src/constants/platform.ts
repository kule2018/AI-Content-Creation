/**
 * 平台 / 认证方式 / 账号状态的展示常量。
 * 前端页面与后端 accounts.dto.ts 的 PLATFORMS 保持一致，新增平台时两处同步。
 */
import { platformStore } from '@/store/platforms';

export const PLATFORM_OPTIONS = [
  { label: '抖音', value: 'douyin' },
  { label: '小红书', value: 'xiaohongshu' },
  { label: 'B站', value: 'bilibili' },
  { label: '快手', value: 'kuaishou' },
  { label: '视频号 / 公众号', value: 'wechat' },
  { label: '微博', value: 'weibo' },
  { label: '今日头条', value: 'toutiao' },
  { label: '知乎', value: 'zhihu' },
  { label: '其他', value: 'other' },
];

export const AUTH_TYPE_OPTIONS = [
  { label: 'API 凭证（Token）', value: 'api' },
  { label: '浏览器会话（Cookie）', value: 'cookie' },
  { label: 'OAuth 授权', value: 'oauth' },
];

export const ACCOUNT_STATUS_OPTIONS = [
  { label: '启用', value: 'active' },
  { label: '停用', value: 'disabled' },
  { label: '登录态过期', value: 'expired' },
];

const PLATFORM_MAP = new Map(PLATFORM_OPTIONS.map((o) => [o.value, o.label]));
const AUTH_MAP = new Map(AUTH_TYPE_OPTIONS.map((o) => [o.value, o.label]));
const STATUS_MAP = new Map(ACCOUNT_STATUS_OPTIONS.map((o) => [o.value, o.label]));

export function platformLabel(v: string): string {
  // 自定义平台优先用平台配置接口返回的中文名，避免列表里只显示 code
  const custom = platformStore.map[v];
  if (custom) return custom.label;
  return PLATFORM_MAP.get(v) || v || '—';
}

export function platformColor(v: string): string {
  const custom = platformStore.map[v];
  if (custom) return custom.color;
  return (
    {
      douyin: 'neutral',
      xiaohongshu: 'danger',
      bilibili: 'brand',
      kuaishou: 'warning',
      wechat: 'success',
      weibo: 'warning',
      toutiao: 'brand',
      zhihu: 'brand',
      other: 'neutral',
    }[v] || 'neutral'
  );
}

export function authTypeLabel(v: string): string {
  return AUTH_MAP.get(v) || v || '—';
}

export function accountStatusLabel(v: string): string {
  return STATUS_MAP.get(v) || v || '—';
}

export function accountStatusColor(v: string): string {
  return { active: 'success', disabled: 'neutral', expired: 'danger' }[v] || 'neutral';
}

/** 健康分 → 语义色（供列表与看板统一） */
export function healthColor(score: number): string {
  if (score >= 80) return 'success';
  if (score >= 60) return 'warning';
  return 'danger';
}
