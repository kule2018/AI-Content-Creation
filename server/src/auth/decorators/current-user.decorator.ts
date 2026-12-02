import { ExecutionContext, createParamDecorator } from '@nestjs/common';
import type { RequestUser } from '../jwt.strategy';

/**
 * 取当前登录用户：@CurrentUser() user: RequestUser
 * 也可取字段：@CurrentUser('userId') userId: number
 */
export const CurrentUser = createParamDecorator((field: keyof RequestUser | undefined, ctx: ExecutionContext) => {
  const req = ctx.switchToHttp().getRequest<{ user?: RequestUser }>();
  const user = req.user;
  if (!user) return undefined;
  return field ? user[field] : user;
});
