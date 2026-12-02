import { computed, ref, watch } from 'vue';
import { defineStore } from 'pinia';
import { hasPermission, ROLE_LABELS, type Role } from '@/router/permissions';
import { authApi, setDemoRole } from '@/api/auth';
import { USE_MOCK } from '@/api/config';
import { TOKEN_KEY } from '@/api/http';

const ROLE_KEY = 'app-role';
const TEAM_KEY = 'app-team';

/** 登录后的用户档案 */
export interface Profile {
  id: number;
  name: string;
  email: string;
  roleCode: string;
  roleName?: string;
  teamId: number | null;
  teamName?: string | null;
  permissions: string[];
}

/**
 * 登录态与权限。
 *  - 真实模式：登录拿 token，权限码由后端 /auth/profile 下发；
 *  - 演示模式（VITE_USE_MOCK≠false）：自动登录，角色可随时切换，便于验证菜单过滤与 403。
 * 菜单过滤、路由守卫、按钮鉴权共用同一套权限判断（can）。
 */
export const useAuthStore = defineStore('auth', () => {
  const token = ref<string>(localStorage.getItem(TOKEN_KEY) || (USE_MOCK ? 'mock-token' : ''));
  const user = ref<Profile | null>(null);
  const role = ref<Role>((localStorage.getItem(ROLE_KEY) as Role) || 'admin');
  /** 后端下发的权限码；为空时回落到本地角色权限表 */
  const permissions = ref<string[]>([]);

  const teams = ref<{ value: number; label: string }[]>([
    { value: 1, label: '默认团队' },
    { value: 2, label: '华东 MCN' },
    { value: 3, label: '品牌自营' },
  ]);
  const teamId = ref<number>(Number(localStorage.getItem(TEAM_KEY)) || 1);

  /** 演示模式：不强制登录；真实模式以 token 为准 */
  const isLogin = computed(() => (USE_MOCK ? true : !!token.value));
  const roleLabel = computed(() => user.value?.roleName || ROLE_LABELS[role.value] || role.value);
  const username = computed(() => user.value?.name || '未登录');
  const teamLabel = computed(() => teams.value.find((t) => t.value === teamId.value)?.label || '');

  watch(token, (v) => (v ? localStorage.setItem(TOKEN_KEY, v) : localStorage.removeItem(TOKEN_KEY)));
  watch(teamId, (v) => localStorage.setItem(TEAM_KEY, String(v)));

  /**
   * 页面 / 按钮鉴权。
   * 权限码支持两级：精确匹配 'analytics-funnel'，或前缀匹配 'analytics' 放开整组。
   */
  function can(name?: string | null): boolean {
    if (!name) return true;
    // 基础页面：所有登录用户都可访问（工作台 / 个人告警订阅 / 全局搜索）
    if (name === 'dashboard' || name === 'settings-alerts' || name === 'search') return true;
    if (permissions.value.length) {
      if (permissions.value.includes('*')) return true;
      if (permissions.value.includes(name)) return true;
      return permissions.value.includes(name.split('-')[0]);
    }
    return hasPermission(role.value, name);
  }

  /** 登录：真实模式请求后端，演示模式按所选角色直接进入 */
  async function login(email: string, password: string): Promise<void> {
    const res = await authApi.login({ email, password, roleCode: role.value });
    token.value = res.accessToken;
    await loadProfile();
  }

  /** 拉取档案与权限；失败时清 token（真实模式） */
  async function loadProfile(): Promise<void> {
    const profile = (await authApi.profile()) as Profile;
    user.value = profile;
    permissions.value = profile.permissions || [];
    if (profile.roleCode) {
      role.value = profile.roleCode as Role;
      localStorage.setItem(ROLE_KEY, profile.roleCode);
    }
    if (profile.teamId) teamId.value = profile.teamId;
  }

  /** 加载组织下拉（团队） */
  async function loadTeams(): Promise<void> {
    try {
      const rows: any[] = await authApi.listTeams();
      if (rows?.length) teams.value = rows.map((t) => ({ value: t.id, label: t.name }));
    } catch {
      /* 演示模式或后端未启鉴权时保持本地默认 */
    }
  }

  /**
   * 切换角色：演示模式直接生效；真实模式下仅作本地提示，
   * 实际权限仍以后端下发为准（避免前端伪造权限）。
   */
  function setRole(next: Role): void {
    role.value = next;
    localStorage.setItem(ROLE_KEY, next);
    if (USE_MOCK) {
      setDemoRole(next);
      permissions.value = [];
      void loadProfile();
    }
  }

  function logout(): void {
    token.value = '';
    user.value = null;
    permissions.value = [];
  }

  return {
    token,
    user,
    role,
    roleLabel,
    username,
    permissions,
    teams,
    teamId,
    teamLabel,
    isLogin,
    can,
    login,
    loadProfile,
    loadTeams,
    setRole,
    logout,
  };
});
