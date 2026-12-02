import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { AuditService } from './audit.service';

/** 需要跳过的路径：登录由 AuthService 显式记录，健康检查不算业务动作 */
const SKIP_PREFIX = ['/health', '/auth/login'];

/**
 * 全局审计拦截器：对所有写操作（POST / PATCH / PUT / DELETE）自动留痕。
 * 记录内容只包含「方法 + 路径 + 去敏后的请求体」，不落任何密码 / 凭证明文。
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly audit: AuditService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();

    const req = context.switchToHttp().getRequest<any>();
    const method: string = String(req?.method || '').toUpperCase();
    const url: string = String(req?.originalUrl || req?.url || '');

    const isWrite = ['POST', 'PATCH', 'PUT', 'DELETE'].includes(method);
    const skip = SKIP_PREFIX.some((p) => url.startsWith(p));
    if (!isWrite || skip) return next.handle();

    const user = req?.user;
    const action = `${method.toLowerCase()} ${url.split('?')[0]}`;

    return next.handle().pipe(
      tap(() => {
        void this.audit.record({
          userId: user?.userId,
          userName: user?.name,
          action,
          targetType: 'http',
          targetId: url.split('?')[0],
          detail: sanitize(req?.body),
          ip: clientIp(req),
        });
      }),
    );
  }
}

/** 去掉敏感字段，避免把密码 / Key 写进审计日志 */
function sanitize(body: unknown): Record<string, any> | undefined {
  if (!body || typeof body !== 'object') return undefined;
  const deny = ['password', 'apiKey', 'credential', 'token', 'cookie', 'secret'];
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(body as Record<string, any>)) {
    out[k] = deny.some((d) => k.toLowerCase().includes(d)) ? '***' : v;
  }
  return out;
}

function clientIp(req: any): string {
  return String(req?.headers?.['x-forwarded-for'] || req?.ip || req?.socket?.remoteAddress || '');
}
