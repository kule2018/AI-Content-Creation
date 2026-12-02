import { ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

/**
 * JWT 守卫：带 @Public() 的接口直接放行。
 * 是否注册为全局守卫由环境变量 AUTH_ENABLED 决定（见 main.ts），
 * 未开启时后端为开放模式，方便本地联调与演示。
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;
    // 本地开放模式（AUTH_ENABLED=false，生产启动校验会拒绝该组合）：
    // 控制器类上直接 @UseGuards(JwtAuthGuard) 的接口也必须放行，
    // 否则 .env 里的开关只能关掉全局守卫，大部分业务接口仍然 401。
    if ((process.env.AUTH_ENABLED ?? 'true') === 'false') return true;
    return super.canActivate(context);
  }
}
