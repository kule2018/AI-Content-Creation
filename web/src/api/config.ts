/**
 * 数据源开关。
 *
 * 开发环境（vite dev）：默认走内置 Mock，后端 / MySQL 没起来也能完整演示；
 * 生产构建（vite build）：默认走真实接口，必须显式 VITE_USE_MOCK=true 才用 Mock。
 *
 * 为什么要区分：之前两种情况都默认 Mock，一旦部署时漏配 .env.local（它还在 .gitignore 里），
 * 线上就会显示演示数据、写操作不落库、且 `isLogin` 恒为 true——等于无需登录看全站。
 */
const raw = String(import.meta.env.VITE_USE_MOCK ?? '');

export const USE_MOCK: boolean = import.meta.env.PROD ? raw === 'true' : raw !== 'false';
