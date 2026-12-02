import { SetMetadata } from '@nestjs/common';

export const PERMISSIONS_KEY = 'permissions';

/**
 * 页面级权限码（与前端路由 name 保持一致，如 `ai-prompts`、`settings`）。
 *
 * 之前 `Role.permissions` 只在登录时回传给前端做菜单过滤，服务端从不校验，
 * 直连接口就能绕过菜单；这个装饰器让同一个权限码在后端也生效。
 *
 * 匹配规则与前端一致：精确命中，或用前缀放开整组（`ai` 覆盖 `ai-usage`）。
 */
export const Permissions = (...codes: string[]) => SetMetadata(PERMISSIONS_KEY, codes);
