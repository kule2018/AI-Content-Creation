/**
 * RBAC 权限与角色定义。
 *
 * 权限码直接复用「路由名」，并支持两级：
 *   - 精确匹配：'analytics-funnel' 只放开这一个页面；
 *   - 前缀匹配：'analytics' 放开该导航组下的全部子页面。
 * 这样菜单过滤、路由守卫、页面内按钮鉴权三处用的是同一份真值，不会出现
 * 「菜单隐藏了但 URL 还能直达」的漏洞。
 */

export type Role = 'admin' | 'operator' | 'reviewer' | 'agent' | 'viewer';

export const ROLE_LABELS: Record<Role, string> = {
  admin: '超级管理员',
  operator: '运营',
  reviewer: '审核员',
  agent: '客服 / 获客',
  viewer: '只读观察者',
};

/**
 * 所有角色都可访问的基础页面：
 *  - dashboard：工作台；
 *  - settings-alerts：个人告警订阅（按用户存偏好，不涉及团队/平台配置）；
 *  - search：全局搜索（后端按租户隔离，对全员开放）。
 */
const BASE_PAGES = new Set(['dashboard', 'settings-alerts', 'search']);

/** 各角色可见范围（'*' 表示全部） */
export const ROLE_PERMISSIONS: Record<Role, string[]> = {
  admin: ['*'],
  operator: ['dashboard', 'create', 'ai', 'assets', 'accounts', 'publish', 'analytics', 'ops'],
  reviewer: ['dashboard', 'create-content', 'create-review', 'create-templates', 'assets', 'compliance', 'ai-prompts', 'ops'],
  agent: ['dashboard', 'engagement', 'analytics-funnel', 'ops'],
  viewer: ['dashboard', 'analytics'],
};

/**
 * 判断某角色是否拥有指定页面（路由名）权限。
 * @param role 角色
 * @param name 路由名，如 'ai-models'
 */
export function hasPermission(role: Role, name?: string | null): boolean {
  if (!name) return true;
  if (BASE_PAGES.has(name)) return true;
  const perms = ROLE_PERMISSIONS[role] || [];
  if (perms.includes('*')) return true;
  if (perms.includes(name)) return true;
  // 前缀匹配：放开整个导航组
  const group = name.split('-')[0];
  return perms.includes(group);
}
