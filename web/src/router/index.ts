import { createRouter, createWebHistory } from 'vue-router';
import { routes } from './routes';
import { useAuthStore } from '@/stores/auth';

/** 前端路由（history 模式）。部署到无 history fallback 的静态服务器时改用 createWebHashHistory。 */
const router = createRouter({
  history: createWebHistory(),
  routes,
});

/**
 * 路由守卫：
 *  1) 未登录 → /login（携带 redirect 回跳参数）
 *  2) 已登录但当前角色无权限 → /403
 *
 * 菜单过滤与守卫共用 auth.can()，杜绝「菜单隐藏了但 URL 还能直达」。
 */
router.beforeEach((to) => {
  const auth = useAuthStore();

  if (to.name === 'login') return true;
  // 公开页面（如获客落地页）无需登录即可访问
  if ((to.meta as any)?.public) return true;
  if (!auth.isLogin) return { name: 'login', query: { redirect: to.fullPath } };

  const name = String(to.name || '');
  if (name && name !== 'forbidden' && !auth.can(name)) {
    return { name: 'forbidden' };
  }
  return true;
});

router.afterEach((to) => {
  const title = (to.meta as any)?.title;
  document.title = title ? `${title} · 矩阵运营中台` : '矩阵运营中台';
});

export default router;
