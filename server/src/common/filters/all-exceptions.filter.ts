import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';

/**
 * 全局异常过滤：把 HttpException 与未知异常都收敛成统一响应体，
 * 同时打印堆栈，便于排查「模型调用超时 / MCP 子进程崩溃」这类运行时问题。
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exception');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<any>();
    const req = ctx.getRequest<any>();

    const status =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    // 已知异常（4xx / 业务 400）按原样回传；未知异常一律不回原文，
    // 否则 SQL、文件路径、内网地址会直接暴露给调用方。
    const message =
      exception instanceof HttpException
        ? (exception.getResponse() as any)?.message ?? exception.message
        : this.maskError(exception);

    if (status >= 500) this.logger.error(`${req?.method} ${req?.url} -> ${(exception as Error)?.message || message}`, (exception as Error)?.stack);

    res.status(status).json({
      code: status,
      data: null,
      message: Array.isArray(message) ? message.join('; ') : this.readable(message),
    });
  }

  /**
   * 未知异常的对外文案：开发环境保留原文便于排障，其它环境只给通用提示。
   */
  private maskError(exception: unknown): string {
    const raw = (exception as Error)?.message || '内部服务错误';
    if ((process.env.NODE_ENV || '') !== 'production') return raw;
    // 基础设施类错误仍给可操作提示（这类信息不含业务数据）
    const infra = /ETIMEDOUT|ECONNREFUSED|ENOTFOUND|EHOSTREACH|ER_ACCESS_DENIED_ERROR|ER_BAD_DB_ERROR|ER_NO_SUCH_TABLE|EAI_AGAIN|getaddrinfo/i;
    return infra.test(raw) ? this.readable(raw) : '服务内部错误，请稍后重试或联系管理员';
  }

  /**
   * 把底层基础设施错误翻成人看得懂的话。
   * 之前 MySQL 抖一下前端只看到 500 + "connect ETIMEDOUT"，很难判断是数据库还是业务代码。
   */
  private readable(message: unknown): string {
    const raw = String(message || '');
    if (/ETIMEDOUT|ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|PROTOCOL_CONNECTION_LOST/i.test(raw)) {
      return `数据库不可用（${raw}）：请确认 MySQL 已启动、端口与账号密码正确（server/.env 的 DB_*）`;
    }
    if (/ER_ACCESS_DENIED_ERROR/i.test(raw)) return '数据库账号密码错误或无权限（检查 server/.env 的 DB_USER / DB_PASS）';
    if (/ER_BAD_DB_ERROR/i.test(raw)) return '数据库不存在（检查 DB_NAME，或先执行 npm run db:migrate）';
    if (/ER_NO_SUCH_TABLE/i.test(raw)) return `数据表缺失：${raw}（开发环境设 DB_SYNC=true，生产执行迁移）`;
    if (/getaddrinfo|EAI_AGAIN/i.test(raw)) return `域名解析失败：${raw}`;
    return raw;
  }
}
