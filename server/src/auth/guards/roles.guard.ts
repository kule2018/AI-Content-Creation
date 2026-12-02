import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../decorators/roles.decorator';
import type { RequestUser } from '../jwt.strategy';

/** 角色守卫：配合 @Roles('admin') 使用，未声明角色的接口默认放行。 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || !required.length) return true;
    // 本地开放模式没有登录态：@Roles 若继续拦截，演示接口会全部 403
    if ((process.env.AUTH_ENABLED ?? 'true') === 'false') return true;
    const req = context.switchToHttp().getRequest<{ user?: RequestUser }>();
    return !!req.user && required.includes(req.user.role);
  }
}
