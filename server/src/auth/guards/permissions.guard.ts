import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { AuthService } from '../auth.service';
import type { RequestUser } from '../jwt.strategy';

/** 角色权限码缓存时长：角色极少改动，避免每个请求都查库 */
const CACHE_TTL = 60_000;

/**
 * 页面级权限校验（服务端强制）。
 *
 * 使用约束：必须挂在 JwtAuthGuard 之后（同一个 @UseGuards 里排在最后），
 * 因为它依赖 `request.user`；没有 user 的请求（OAuth 回调等公开接口）直接放行，
 * 公开接口的准入由各自的守卫负责。
 *
 * 未标注 @Permissions 的路由一律放行，便于按模块逐步覆盖，不制造一次性大改。
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  private readonly cache = new Map<string, { codes: string[]; at: number }>();

  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required?.length) return true;

    const user: RequestUser | undefined = context.switchToHttp().getRequest()?.user;
    if (!user?.role) return true;
    if (user.role === 'admin') return true;

    const codes = await this.codesOf(user.role);
    return required.some((code) => codes.includes(code) || codes.includes(code.split('-')[0]));
  }

  private async codesOf(role: string): Promise<string[]> {
    const hit = this.cache.get(role);
    if (hit && Date.now() - hit.at < CACHE_TTL) return hit.codes;
    const codes = await this.auth.permissionsOf(role);
    this.cache.set(role, { codes, at: Date.now() });
    return codes;
  }
}
