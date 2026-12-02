import { ForbiddenException } from '@nestjs/common';
import type { RequestUser } from './jwt.strategy';
import type { TeamsService } from './teams.service';

/**
 * 多租户边界（后端强制，不依赖前端菜单）。
 *
 * 设计原则：团队归属只认 JWT 里的 `teamId`，不看请求参数。
 *  - 管理员：可以显式指定 `?teamId=` 查看任一团队，不传则看全平台（运维视角）；
 *  - 其它角色：无论请求里传什么，一律收敛到自己所属团队，防止「改个查询参数就看别家数据」。
 *
 * 列表查询用 `tenantScope()` 取过滤值，详情查询用 `assertTeam()` 做归属校验。
 */

/** 本次请求允许查询的团队 ID；undefined 表示不限制（仅管理员或未开启鉴权时可能拿到） */
export function tenantScope(user?: RequestUser, requested?: number | string | null): number | undefined {
  // AUTH_ENABLED=false 的本地联调模式没有 user：保持不受限，否则所有列表接口都会 403
  if (!user) return undefined;
  const claimed = user.teamId ?? undefined;
  if (user.role === 'admin') {
    const v = Number(requested);
    return Number.isFinite(v) && v > 0 ? v : undefined;
  }
  if (claimed) return claimed;
  // 非管理员但没有团队：过去这里返回 undefined，在服务层等价于「不加团队过滤」，
  // 等于把全平台数据（含别家团队）开放给一个本应受租户约束的账号。
  // 管理员创建用户时可以不指定团队，因此这是可达状态，必须显式拒绝而不是放行。
  throw new ForbiddenException('当前账号未归属任何团队，无权访问该数据，请联系管理员分配团队');
}

/**
 * 校验某条资源能否被当前用户访问。
 * @param teamId 资源所属团队；null / undefined 视为平台级公共数据，放行
 */
export async function assertTeam(
  user: RequestUser | undefined,
  teamId: number | null | undefined,
  teams: TeamsService,
  message = '无权访问其他团队的数据',
): Promise<void> {
  if (!teamId) return;
  if (user?.role === 'admin') return;
  const claimed = user?.teamId;
  if (!claimed) throw new ForbiddenException(message);
  const scope = await teams.scopeIds(claimed);
  if (!scope.includes(Number(teamId))) throw new ForbiddenException(message);
}
