<template>
  <div class="shell" :class="{ 'is-collapsed': collapsed }">
    <!-- 窄屏遮罩 -->
    <div v-if="drawerOpen" class="shell__mask" @click="drawerOpen = false" />

    <!-- ============ 侧边导航 ============ -->
    <aside class="shell__side" :class="{ 'is-open': drawerOpen }">
      <div class="shell__brand">
        <span class="shell__mark">AI</span>
        <span v-show="!collapsed" class="shell__names">
          <b>矩阵运营中台</b>
          <small>AI 内容 · 分发 · 获客</small>
        </span>
      </div>

      <div class="shell__actions">
        <DsButton block variant="primary" size="md" @click="go('/create/content')">
          {{ collapsed ? '+' : '+ 新建内容' }}
        </DsButton>
      </div>

      <div class="shell__menu">
        <DsMenu :model-value="route.path" :items="navItems" :collapsed="collapsed" :width="232" @select="onSelect" />
      </div>

      <div class="shell__foot">
        <button class="shell__mini" :title="isDark ? '切换到浅色' : '切换到深色'" @click="toggleTheme()">
          <svg viewBox="0 0 24 24"><path :d="isDark ? SUN : MOON" /></svg>
          <span v-show="!collapsed">{{ isDark ? '浅色模式' : '深色模式' }}</span>
        </button>
        <button class="shell__mini" title="折叠侧边栏（Ctrl/⌘ + B）" @click="toggleCollapse">
          <svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h10M4 18h16" /></svg>
          <span v-show="!collapsed">收起侧边栏</span>
        </button>
      </div>
    </aside>

    <!-- ============ 右侧主区 ============ -->
    <div class="shell__main">
      <!-- 顶栏：面包屑 + 团队 + 全局搜索 + 任务中心 + 通知 + 用户 -->
      <header class="hdr">
        <div class="hdr__left">
          <button v-if="isNarrow" class="hdr__burger" title="菜单" @click="drawerOpen = true">
            <svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
          </button>
          <DsBreadcrumb :items="crumbs" @click="onCrumb" />
        </div>

        <div class="hdr__right">
          <DsSelect v-model="auth.teamId" :options="auth.teams" class="hdr__team" />
          <DsTag color="neutral" variant="soft" size="sm">{{ auth.roleLabel }}</DsTag>

          <div ref="searchRef" class="hdr__search">
            <TopSearch :routes="routeTree" placeholder="搜索菜单（Ctrl/⌘ + K）" />
          </div>

          <span class="hdr__bell" @click="taskOpen = true">
            <IconButton icon="Bell" title="任务中心" />
            <em v-if="taskCenter.badge" class="hdr__badge">{{ taskCenter.badge }}</em>
          </span>
          <span class="hdr__bell" @click="notifyOpen = true">
            <IconButton icon="Mail" title="通知" />
            <em v-if="notifyTotal" class="hdr__badge">{{ notifyTotal }}</em>
          </span>

          <DsDropdown :items="userMenu" placement="bottom-end" @command="onUserCommand">
            <button class="hdr__user">
              <span class="hdr__avatar">{{ initial }}</span>
              <span class="hdr__uname">{{ auth.username }}</span>
            </button>
          </DsDropdown>
        </div>
      </header>

      <!-- 页面标签页 -->
      <nav class="tabbar" v-if="tabStore.tabs.length">
        <div
          v-for="t in tabStore.tabs"
          :key="t.name"
          class="tab"
          :class="{ 'is-active': t.name === tabStore.active }"
          @click="goTab(t)"
          @contextmenu.prevent="openCtx($event, t)"
        >
          {{ t.title }}
          <span v-if="!t.fixed" class="tab__x" @click.stop="tabStore.close(t.name)">✕</span>
        </div>
      </nav>

      <main class="body">
        <RouterView v-slot="{ Component }">
          <component :is="Component" />
        </RouterView>
      </main>
    </div>

    <!-- ============ 任务中心弹窗（居中，可拖拽缩放 / 最大化） ============ -->
    <BaseDrawer v-model:visible="taskOpen" title="任务中心" size="480px">
      <div class="drawer-list">
        <div v-if="taskCenter.loading && !taskGroups.length" class="drawer-hint">正在加载任务…</div>
        <div v-else-if="taskCenter.error" class="drawer-hint drawer-hint--error">
          {{ taskCenter.error }}
        </div>
        <template v-else>
          <div v-for="g in taskGroups" :key="g.key" class="drawer-group">
            <div class="drawer-group__head">
              <b>{{ g.title }}</b>
              <DsTag :color="g.color" size="sm">{{ g.total }}</DsTag>
            </div>
            <div v-for="it in g.items" :key="`${g.key}-${it.id}`" class="drawer-item" @click="go(g.path)">
              <span>{{ it.text }}</span>
              <small>{{ it.time }}</small>
            </div>
            <div v-if="g.total > g.items.length" class="drawer-more" @click="go(g.path)">
              查看全部 {{ g.total }} 条 →
            </div>
          </div>
          <EmptyState v-if="!taskGroups.length" text="暂无进行中的任务" size="sm" />
        </template>
        <div class="drawer-hint">
          {{ taskCenter.updatedAt ? `数据来自任务中心接口，${timeOf(taskCenter.updatedAt)} 更新；打开期间每 15 秒自动刷新。` : '数据来自任务中心接口（发布中 / 待审核 / 失败待处理）。' }}
          {{ rt.connected ? '实时通道已连接，任务状态变化会立即刷新。' : '' }}
        </div>
      </div>
    </BaseDrawer>

    <!-- ============ 通知弹窗（居中，可拖拽缩放 / 最大化） ============ -->
    <BaseDrawer v-model:visible="notifyOpen" title="通知" size="520px">
      <div class="nt">
        <div class="nt__bar">
          <div class="nt__tabs">
            <button
              v-for="t in notifyTabs"
              :key="t.key"
              class="nt__tab"
              :class="{ 'is-active': notify.status === t.key }"
              @click="notify.setStatus(t.key)"
            >
              {{ t.label }}
              <em v-if="t.key === 'unread' && notify.unread">{{ notify.unread }}</em>
            </button>
          </div>
          <div class="nt__ops">
            <DsButton variant="text" size="sm" :disabled="!notify.unread" @click="onMarkAllRead">全部已读</DsButton>
            <DsButton variant="text" size="sm" :disabled="!hasReadNotify" @click="onClearRead">清空已读</DsButton>
          </div>
        </div>

        <div class="nt__filters">
          <DsSelect v-model="notifyLevel" :options="levelOptions" placeholder="全部级别" />
          <DsSelect v-model="notifyCategory" :options="categoryOptions" placeholder="全部分类" />
        </div>

        <div v-if="notify.loading && !notify.list.length" class="drawer-hint">正在加载通知…</div>

        <div class="nt__list">
          <div
            v-for="n in notify.list"
            :key="n.id"
            class="nt__item"
            :class="{ 'is-unread': !n.read }"
            @click="openNotification(n)"
          >
            <span class="nt__dot" :class="`is-${n.level}`" />
            <div class="nt__main">
              <div class="nt__head">
                <b>{{ n.title }}</b>
                <small>{{ relativeTime(n.createdAt) }}</small>
              </div>
              <p class="nt__text">{{ n.text }}</p>
              <div class="nt__meta">
                <DsTag size="sm" color="neutral" variant="soft">{{ categoryLabel(n.category) }}</DsTag>
                <span v-if="n.linkPath" class="nt__link">去处理 →</span>
                <button class="nt__del" @click.stop="onRemoveNotification(n.id)">删除</button>
              </div>
            </div>
          </div>
          <EmptyState v-if="!notify.loading && !notify.list.length" text="暂无通知" size="sm" />
        </div>

        <div class="drawer-hint">
          发布失败转人工、账号登录态临期、评论命中熔断等事件会自动落库并生成通知；
          {{ rt.connected ? '当前实时通道已连接，告警即时刷新。' : '当前未连上实时通道，内容来自通知中心接口。' }}
        </div>
      </div>
    </BaseDrawer>

    <!-- 标签页右键菜单 -->
    <div
      v-if="ctx.visible"
      class="ctx"
      :style="{ left: ctx.x + 'px', top: ctx.y + 'px' }"
    >
      <div class="ctx__item" @click="doCtx('close')">关闭</div>
      <div class="ctx__item" @click="doCtx('others')">关闭其他</div>
      <div class="ctx__item" @click="doCtx('right')">关闭右侧</div>
    </div>

    <!-- 全局 Toast 容器（不用 DsAppShell 时需自行挂载一次） -->
    <DsToast />
    <!-- 全局确认弹窗容器：confirm() 依赖它渲染并回传结果，缺失会导致所有 await confirm(...) 永久挂起（删除等确认操作失效） -->
    <DsConfirm />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter, type RouteRecordRaw } from 'vue-router';
import { DsConfirm, DsMenu, DsToast, IconButton, TopSearch, getIcon, useTheme, useToast } from '@ds';
import type { CrumbItem, DropdownItem, NavItem } from '@ds';
import moduleRoutes, { searchRoutes as routeTree } from '@/router/routes';
import { useAuthStore } from '@/stores/auth';
import { useRealtimeStore } from '@/stores/realtime';
import { useNotificationStore } from '@/stores/notifications';
import { useTaskCenterStore } from '@/stores/taskCenter';
import { platformLabel } from '@/constants/platform';
import { USE_MOCK } from '@/api/config';
import { useTabsStore, type TabItem } from '@/stores/tabs';
import { ROLE_LABELS, type Role } from '@/router/permissions';

const SUN = 'M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6l1.4 1.4m10 10 1.4 1.4M5.6 18.4 7 17m10-10 1.4-1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z';
const MOON = 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z';

/**
 * 全站布局外壳。
 * 侧边导航由路由表递归生成并叠加 RBAC 过滤；顶栏提供团队切换、全局搜索、
 * 任务中心与通知；内容区上方是面包屑与多标签页。
 */

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const tabStore = useTabsStore();
const toast = useToast();
const { isDark, toggleTheme } = useTheme();

/* ---------------- 侧边栏折叠 / 窄屏 ---------------- */
const COLLAPSE_KEY = 'shell-collapsed';
const collapsed = ref(false);
const drawerOpen = ref(false);
const isNarrow = ref(false);

function toggleCollapse(): void {
  collapsed.value = !collapsed.value;
  localStorage.setItem(COLLAPSE_KEY, collapsed.value ? '1' : '0');
}

function onResize(): void {
  const narrow = window.innerWidth < 960;
  if (narrow !== isNarrow.value) {
    isNarrow.value = narrow;
    if (!narrow) drawerOpen.value = false;
  }
  if (narrow) collapsed.value = false;
}

/* ---------------- 导航（路由派生 + 权限过滤） ---------------- */
type RouteNode = RouteRecordRaw & { children?: RouteNode[] };

function toNav(r: RouteNode, prefix = ''): NavItem | null {
  const m = (r.meta || {}) as Record<string, any>;
  if (m.hidden) return null;
  const full = `${prefix}/${String(r.path)}`;
  if (r.children?.length) {
    const kids = r.children.map((c) => toNav(c, full)).filter(Boolean) as NavItem[];
    // 子页面全部无权限时，整组不显示
    if (!kids.length) return null;
    return { label: m.title, to: full, icon: getIcon(m.icon), children: kids };
  }
  if (!auth.can(String(r.name))) return null;
  return { label: m.title, to: full };
}

const navItems = computed<NavItem[]>(() =>
  (moduleRoutes as RouteNode[]).map((r) => toNav(r)).filter(Boolean) as NavItem[],
);

/* ---------------- 面包屑 ---------------- */
const crumbs = computed<CrumbItem[]>(() =>
  route.matched
    .filter((m) => (m.meta as any)?.title)
    .map((m) => ({ label: (m.meta as any).title as string, value: m.path })),
);

function onCrumb(item: CrumbItem): void {
  if (item.value) router.push(item.value);
}

/* ---------------- 标签页 ---------------- */
watch(
  () => [route.name, route.fullPath],
  () => {
    const name = String(route.name || '');
    const title = (route.meta as any)?.title as string;
    if (!name || !title || (route.meta as any)?.hidden) return;
    tabStore.open({ name, path: route.fullPath, title, fixed: name === 'dashboard' });
  },
  { immediate: true },
);

function goTab(t: TabItem): void {
  router.push(t.path);
}

/* 标签页右键菜单 */
const ctx = ref({ visible: false, x: 0, y: 0, name: '' });
function openCtx(e: MouseEvent, t: TabItem): void {
  ctx.value = { visible: true, x: e.clientX, y: e.clientY, name: t.name };
}
function doCtx(action: string): void {
  const name = ctx.value.name;
  if (action === 'close') tabStore.close(name);
  if (action === 'others') tabStore.closeOthers(name);
  if (action === 'right') tabStore.closeRight(name);
  ctx.value.visible = false;
}

/* ---------------- 顶栏：用户菜单 / 搜索 / 任务 ---------------- */
const initial = computed(() => auth.username.slice(0, 1));

/** 演示模式下才提供角色切换；真实环境权限由后端下发，前端不允许伪造 */
const isDemo = USE_MOCK;

const userMenu = computed<DropdownItem[]>(() => [
  { command: 'profile', label: '个人资料', icon: 'User' },
  { command: 'settings', label: '系统设置', icon: 'Setting' },
  { command: 'divider', label: '', divider: true },
  ...(isDemo
    ? [
        { command: 'role-group', label: `切换角色（当前：${auth.roleLabel}）`, group: true } as DropdownItem,
        ...(Object.keys(ROLE_LABELS) as Role[]).map(
          (r) =>
            ({
              command: `role:${r}`,
              label: ROLE_LABELS[r],
              icon: r === auth.role ? 'Check' : undefined,
            }) as DropdownItem,
        ),
      ]
    : []),
  { command: 'logout', label: '退出登录', icon: 'LogOut' },
]);

const searchRef = ref<HTMLElement | null>(null);

function onUserCommand(cmd: string | number): void {
  const value = String(cmd);
  if (value.startsWith('role:')) {
    const next = value.slice(5) as Role;
    auth.setRole(next);
    toast.success(`已切换为「${ROLE_LABELS[next]}」`);
    // 当前页面在新角色下无权限时，退回工作台
    if (!auth.can(String(route.name))) router.push('/dashboard');
    return;
  }
  if (value === 'profile' || value === 'settings') router.push('/settings/team');
  if (value === 'logout') {
    auth.logout();
    toast.info('已退出登录');
    router.push('/login');
  }
}

function onKeydown(e: KeyboardEvent): void {
  const el = e.target as HTMLElement | null;
  const tag = el?.tagName?.toLowerCase();
  const typing = tag === 'input' || tag === 'textarea' || el?.isContentEditable;

  // Ctrl / ⌘ + K 唤起全局菜单搜索
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    searchRef.value?.querySelector('input')?.focus();
    return;
  }
  // Ctrl / ⌘ + B 折叠侧边栏
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b' && !typing) {
    e.preventDefault();
    if (isNarrow.value) drawerOpen.value = !drawerOpen.value;
    else toggleCollapse();
  }
}

function onDocClick(): void {
  if (ctx.value.visible) ctx.value.visible = false;
}

onMounted(() => {
  collapsed.value = localStorage.getItem(COLLAPSE_KEY) === '1';
  onResize();
  // 进入应用时补齐档案与团队下拉（失败不影响演示模式）
  void auth.loadTeams();
  if (!auth.user) {
    auth.loadProfile().catch(() => undefined);
  }
  // 建立 WebSocket 连接（仅用于即时刷新任务/通知，数据本身始终来自接口）
  rt.start();
  // 通知中心：拉取未读数与首屏列表
  void notify.load();
  window.addEventListener('resize', onResize);
  window.addEventListener('keydown', onKeydown);
  window.addEventListener('click', onDocClick);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', onResize);
  window.removeEventListener('keydown', onKeydown);
  window.removeEventListener('click', onDocClick);
  rt.stop();
  taskCenter.stopPolling();
});

/* ---------------- 任务中心（真实数据：/api/tasks/center） / 通知 ---------------- */
const taskOpen = ref(false);
const notifyOpen = ref(false);

/** 实时仓库：仅用于提示实时通道状态与触发刷新，不再作为任务数据来源 */
const rt = useRealtimeStore();
/** 任务中心：发布中 / 待审核 / 失败待处理，全部以接口为准 */
const taskCenter = useTaskCenterStore();
/** 通知中心：列表 / 未读 / 已读状态全部以接口为准 */
const notify = useNotificationStore();

function timeOf(v?: string | null): string {
  if (!v) return '';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
}

/** 接口分组 → 抽屉展示结构（文案、时间、跳转路径） */
const taskGroups = computed(() =>
  taskCenter.groups.map((g) => ({
    key: g.key,
    title: g.title,
    color: g.color,
    path: g.path,
    total: g.total,
    items: (g.items || []).map((it) => ({
      id: it.id,
      time: timeOf(it.at),
      text:
        it.kind === 'content'
          ? `待审核 · ${it.title}${it.errorMessage ? `（${it.errorMessage}）` : ''}`
          : `${it.platform ? platformLabel(it.platform) : '发布'} · ${it.title}${
              it.status === 'failed' || it.status === 'manual'
                ? ` 失败：${it.errorMessage || it.errorCode || '未知原因'}`
                : ''
            }`,
    })),
  })),
);

/** 打开抽屉：立即拉取 + 15s 轮询；关闭后降频到 60s，保证顶栏角标不过期 */
watch(taskOpen, (open) => {
  void taskCenter.load();
  taskCenter.startPolling(open ? 15_000 : 60_000);
});

/** 实时网关推送到达时，任务中心同步刷新（仍在打开状态才拉） */
watch(
  () => rt.events.length,
  () => {
    if (taskOpen.value) void taskCenter.load();
  },
);

/** 登录后先取一次角标数据，并低频轮询保持角标新鲜 */
onMounted(() => {
  void taskCenter.load();
  taskCenter.startPolling(60_000);
});
/** 顶栏角标只反映未读数，已读通知不占角标 */
const notifyTotal = computed(() => notify.unread);
/** 「清空已读」在当前列表里是否有可清内容 */
const hasReadNotify = computed(() => notify.list.some((n) => n.read));

/* ---------------- 通知抽屉：筛选 / 已读 / 跳转 ---------------- */
const notifyTabs: { key: 'all' | 'unread' | 'read'; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'unread', label: '未读' },
  { key: 'read', label: '已读' },
];
const notifyLevel = ref('');
const notifyCategory = ref('');
const levelOptions = [
  { label: '仅看危险', value: 'danger' },
  { label: '仅看警告', value: 'warning' },
  { label: '仅看提示', value: 'info' },
];
const categoryOptions = [
  { label: '发布', value: 'publish' },
  { label: '账号', value: 'account' },
  { label: '获客', value: 'engagement' },
  { label: '合规', value: 'compliance' },
  { label: '系统', value: 'system' },
];
const CATEGORY_LABELS: Record<string, string> = {
  publish: '发布',
  account: '账号',
  engagement: '获客',
  compliance: '合规',
  system: '系统',
};
function categoryLabel(c: string): string {
  return CATEGORY_LABELS[c] || '系统';
}

/** 级别 / 分类变化时回到第一页重新拉取 */
watch([notifyLevel, notifyCategory], () => {
  notify.setFilter({ level: notifyLevel.value, category: notifyCategory.value });
});

/** 打开抽屉时刷新一次，避免展示过期数据 */
watch(notifyOpen, (open) => {
  if (open) void notify.load();
});

/** 点击通知：标记已读 + 跳转处理页 */
async function openNotification(n: any): Promise<void> {
  if (!n.read) void notify.markRead(n.id);
  if (n.linkPath) {
    notifyOpen.value = false;
    await router.push(n.linkPath);
  }
}

async function onMarkAllRead(): Promise<void> {
  try {
    const affected = await notify.markAllRead();
    toast.success(affected ? `已将 ${affected} 条通知标记为已读` : '没有未读通知');
  } catch (e: any) {
    toast.error(e?.message || '操作失败');
  }
}

async function onClearRead(): Promise<void> {
  try {
    const affected = await notify.clearRead();
    toast.success(affected ? `已清空 ${affected} 条已读通知` : '没有可清空的已读通知');
  } catch (e: any) {
    toast.error(e?.message || '操作失败');
  }
}

async function onRemoveNotification(id: number): Promise<void> {
  try {
    await notify.remove(id);
  } catch (e: any) {
    toast.error(e?.message || '删除失败');
  }
}

/** 相对时间：1 分钟内「刚刚」，1 小时内「N 分钟前」，当天显示时刻，更早显示日期 */
function relativeTime(v?: string | Date | null): string {
  if (!v) return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  const diff = Date.now() - d.getTime();
  if (diff < 60_000) return '刚刚';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  const sameDay = d.toDateString() === new Date().toDateString();
  if (sameDay) return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  return d.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' });
}

/** 消费实时事件产生的提示 */
watch(
  () => rt.pendingToasts.length,
  () => {
    for (const t of rt.drainToasts()) {
      if (t.level === 'success') toast.success(t.text);
      else if (t.level === 'warning') toast.warning(t.text);
      else toast.error(t.text);
    }
  },
);

/* ---------------- 跳转 ---------------- */
function go(path: string): void {
  drawerOpen.value = false;
  router.push(path);
}

function onSelect(item: NavItem): void {
  go(item.to);
}
</script>

<style scoped>
.shell {
  display: flex;
  height: 100vh;
  height: 100dvh;
  overflow: hidden;
  background: var(--ds-bg);
  color: var(--ds-text);
}

/* ---------- 侧边栏 ---------- */
.shell__side {
  width: 232px;
  flex: 0 0 232px;
  display: flex;
  flex-direction: column;
  background: var(--ds-bg-soft);
  border-right: 1px solid var(--ds-border);
  transition: width var(--ds-dur) var(--ds-ease), flex-basis var(--ds-dur) var(--ds-ease);
}
.shell.is-collapsed .shell__side {
  width: 64px;
  flex-basis: 64px;
}
.shell__brand {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 12px 10px;
  min-width: 0;
}
.shell__mark {
  width: 32px;
  height: 32px;
  flex: 0 0 32px;
  display: grid;
  place-items: center;
  border-radius: 10px;
  background: var(--ds-brand);
  color: #fff;
  font-size: 13px;
  font-weight: 700;
}
.shell__names {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.shell__names b {
  font-size: 14px;
  font-weight: 600;
}
.shell__names small {
  font-size: 11px;
  color: var(--ds-text-3);
  margin-top: 2px;
  white-space: nowrap;
}
.shell__actions {
  padding: 0 12px 10px;
}
.shell__menu {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}
.shell__foot {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 8px 10px;
  border-top: 1px solid var(--ds-border);
}
.shell__mini {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border: 0;
  border-radius: var(--ds-radius);
  background: transparent;
  color: var(--ds-text-3);
  font-size: 13px;
  font-family: inherit;
  cursor: pointer;
  white-space: nowrap;
}
.shell__mini:hover {
  background: var(--ds-bg-hover);
  color: var(--ds-text);
}
.shell__mini svg {
  width: 18px;
  height: 18px;
  flex: 0 0 18px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

/* ---------- 主区 ---------- */
.shell__main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.hdr {
  height: 56px;
  flex: 0 0 56px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 0 16px;
  border-bottom: 1px solid var(--ds-border);
  background: var(--ds-bg);
}
.hdr__left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.hdr__right {
  display: flex;
  align-items: center;
  gap: 8px;
}
.hdr__burger,
.hdr__user {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 32px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--ds-radius-sm);
  background: transparent;
  color: var(--ds-text-2);
  font-family: inherit;
  font-size: 13px;
  cursor: pointer;
}
.hdr__burger:hover,
.hdr__user:hover {
  background: var(--ds-bg-hover);
}
.hdr__burger svg {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
}
.hdr__avatar {
  width: 26px;
  height: 26px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: var(--ds-brand);
  color: #fff;
  font-size: 12px;
  font-weight: 600;
}
.hdr__uname {
  max-width: 90px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.hdr__team {
  width: 130px;
}
.hdr__search {
  width: 220px;
}
.hdr__bell {
  position: relative;
  display: inline-flex;
}
.hdr__badge {
  position: absolute;
  top: -2px;
  right: -2px;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  display: grid;
  place-items: center;
  border-radius: 8px;
  background: var(--ds-danger, #e5484d);
  color: #fff;
  font-size: 10px;
  font-style: normal;
  font-weight: 600;
}

/* ---------- 标签页 ---------- */
.tabbar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 16px;
  border-bottom: 1px solid var(--ds-border);
  background: var(--ds-bg);
  overflow-x: auto;
}
.tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 10px;
  border-radius: var(--ds-radius-sm);
  border: 1px solid var(--ds-border);
  color: var(--ds-text-2);
  font-size: var(--ds-font-sm);
  white-space: nowrap;
  cursor: pointer;
}
.tab:hover {
  background: var(--ds-bg-hover);
}
.tab.is-active {
  background: var(--ds-brand-weak);
  border-color: transparent;
  color: var(--ds-brand);
  font-weight: 600;
}
.tab__x {
  font-size: 11px;
  opacity: 0.6;
}
.tab__x:hover {
  opacity: 1;
}

/* ---------- 内容区 ---------- */
.body {
  flex: 1;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 18px 20px 40px;
}
.body > * {
  max-width: 1400px;
  margin: 0 auto;
}

/* ---------- 抽屉内容 ---------- */
.drawer-list {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.drawer-group__head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
  font-size: var(--ds-font-sm);
}
.drawer-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 10px;
  border-radius: var(--ds-radius-sm);
  background: var(--ds-bg-soft);
  font-size: var(--ds-font-sm);
  cursor: pointer;
}
.drawer-item:hover {
  background: var(--ds-bg-hover);
}
.drawer-item small {
  color: var(--ds-text-3);
}
.drawer-hint {
  font-size: var(--ds-font-xs);
  color: var(--ds-text-3);
  line-height: 1.7;
}
.drawer-hint--error {
  color: var(--ds-danger);
}
.drawer-more {
  margin-top: 6px;
  font-size: var(--ds-font-xs);
  color: var(--ds-brand);
  text-align: right;
  cursor: pointer;
}
.drawer-more:hover {
  text-decoration: underline;
}

/* ---------- 通知抽屉 ---------- */
.nt {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.nt__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  border-bottom: 1px solid var(--ds-border);
}
.nt__tabs {
  display: flex;
  gap: 2px;
}
.nt__tab {
  position: relative;
  padding: 7px 12px;
  border: none;
  background: transparent;
  color: var(--ds-text-2);
  font-size: var(--ds-font-sm);
  cursor: pointer;
  border-bottom: 2px solid transparent;
}
.nt__tab.is-active {
  color: var(--ds-brand);
  border-bottom-color: var(--ds-brand);
  font-weight: 600;
}
.nt__tab em {
  margin-left: 4px;
  padding: 0 5px;
  border-radius: 8px;
  background: var(--ds-danger-soft, rgba(240, 68, 56, 0.12));
  color: var(--ds-danger);
  font-size: 11px;
  font-style: normal;
}
.nt__ops {
  display: flex;
  gap: 2px;
  flex: 0 0 auto;
}
.nt__filters {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.nt__list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.nt__item {
  display: flex;
  gap: 8px;
  padding: 10px;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius);
  cursor: pointer;
  transition: background var(--ds-dur) var(--ds-ease), border-color var(--ds-dur) var(--ds-ease);
}
.nt__item:hover {
  background: var(--ds-bg-hover);
}
.nt__item.is-unread {
  background: var(--ds-bg-soft);
  border-color: var(--ds-brand-border, var(--ds-border));
}
.nt__dot {
  flex: 0 0 8px;
  width: 8px;
  height: 8px;
  margin-top: 6px;
  border-radius: 50%;
  background: var(--ds-text-3);
}
.nt__dot.is-danger {
  background: var(--ds-danger);
}
.nt__dot.is-warning {
  background: var(--ds-warning);
}
.nt__dot.is-success {
  background: var(--ds-success);
}
.nt__dot.is-info {
  background: var(--ds-brand);
}
.nt__main {
  flex: 1;
  min-width: 0;
}
.nt__head {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.nt__head b {
  font-size: var(--ds-font-sm);
  font-weight: 600;
}
.nt__head small {
  margin-left: auto;
  flex: 0 0 auto;
  color: var(--ds-text-3);
  font-size: var(--ds-font-xs);
}
.nt__text {
  margin: 4px 0 6px;
  color: var(--ds-text-2);
  font-size: var(--ds-font-sm);
  line-height: 1.6;
  word-break: break-word;
}
.nt__meta {
  display: flex;
  align-items: center;
  gap: 8px;
}
.nt__link {
  color: var(--ds-brand);
  font-size: var(--ds-font-xs);
}
.nt__del {
  margin-left: auto;
  border: none;
  background: transparent;
  color: var(--ds-text-3);
  font-size: var(--ds-font-xs);
  cursor: pointer;
}
.nt__del:hover {
  color: var(--ds-danger);
}

/* ---------- 右键菜单 ---------- */
.ctx {
  position: fixed;
  z-index: 100;
  min-width: 120px;
  padding: 4px;
  border: 1px solid var(--ds-border);
  border-radius: var(--ds-radius);
  background: var(--ds-bg-elevated);
  box-shadow: var(--ds-shadow-md);
}
.ctx__item {
  padding: 6px 10px;
  border-radius: var(--ds-radius-sm);
  font-size: var(--ds-font-sm);
  color: var(--ds-text-2);
  cursor: pointer;
}
.ctx__item:hover {
  background: var(--ds-bg-hover);
  color: var(--ds-text);
}

/* ---------- 窄屏 ---------- */
.shell__mask {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.38);
  z-index: 40;
}
@media (max-width: 960px) {
  .shell__side {
    position: fixed;
    top: 0;
    bottom: 0;
    left: 0;
    z-index: 50;
    width: 260px;
    flex-basis: 260px;
    transform: translateX(-100%);
    transition: transform var(--ds-dur) var(--ds-ease);
    box-shadow: var(--ds-shadow-md);
  }
  .shell__side.is-open {
    transform: translateX(0);
  }
  .shell.is-collapsed .shell__side {
    width: 260px;
    flex-basis: 260px;
  }
  .hdr__search {
    display: none;
  }
}
</style>
