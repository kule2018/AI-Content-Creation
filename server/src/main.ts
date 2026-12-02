import 'reflect-metadata';
import { NestFactory, Reflector } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { loadEnvFiles } from './common/env';

// 必须先于任何 process.env 读取（AUTH_ENABLED / PORT / JWT_SECRET 启动校验）
loadEnvFiles();

/**
 * 应用启动入口。
 * 全局约定：
 *  - 路由前缀 /api
 *  - 统一响应体 { code, data, message }
 *  - 统一参数校验（whitelist 剔除未声明字段）
 *  - 默认注册全局 JWT 守卫（AUTH_ENABLED=false 显式关闭，仅本地联调用），@Public() 接口仍可匿名访问
 *  - CORS 默认只允许显式配置的来源（CORS_ORIGINS，逗号分隔），避免任意站点带凭证跨域
 */

/** 已知的弱密钥兜底值：出现在任何环境都必须被拒绝或至少告警 */
const WEAK_SECRETS = new Set([
  'dev-jwt-secret-please-override',
  'dev-only-secret-please-override-me',
  'changeme',
  'secret',
  'test',
]);

/**
 * 启动自检：密钥、鉴权开关、数据库自动建表。
 * 生产环境命中任一红线直接退出——带默认密钥上线等于把所有加密凭据（API Key / 平台 appSecret / 账号 token）公开。
 */
function assertStartupSecurity(): void {
  const isProd = (process.env.NODE_ENV || '') === 'production';
  const jwt = String(process.env.JWT_SECRET || '');
  const appSecret = String(process.env.APP_SECRET || '');
  const problems: string[] = [];

  if (!jwt || WEAK_SECRETS.has(jwt) || jwt.length < 16) {
    problems.push('JWT_SECRET 未设置或过弱（≥16 位随机值），泄露后任何人可自签管理员令牌');
  }
  if (!appSecret || WEAK_SECRETS.has(appSecret) || appSecret.length < 16) {
    problems.push('APP_SECRET 未设置或过弱（≥16 位随机值），它用于加密 API Key / 平台密钥 / 账号凭证');
  }
  if ((process.env.AUTH_ENABLED ?? 'true') === 'false' && isProd) {
    problems.push('生产环境不允许 AUTH_ENABLED=false（关闭后全站接口匿名可访问）');
  }
  if (isProd && String(process.env.DB_SYNC ?? '') === 'true') {
    problems.push('生产环境不允许 DB_SYNC=true（程序自动改表，存在丢列 / 丢数据风险，请改用迁移）');
  }
  // 默认管理员弱口令：漏配即得到公开已知口令的超级管理员
  const adminEmail = String(process.env.DEFAULT_ADMIN_EMAIL || '');
  const adminPwd = String(process.env.DEFAULT_ADMIN_PASSWORD || '');
  if (isProd && (!adminEmail || adminEmail === 'admin@example.com')) {
    problems.push('生产环境必须显式配置 DEFAULT_ADMIN_EMAIL（不能使用默认 admin@example.com）');
  }
  if (isProd && (!adminPwd || adminPwd === 'admin123456' || adminPwd.length < 10)) {
    problems.push('生产环境必须显式配置 DEFAULT_ADMIN_PASSWORD（≥10 位，且不能是默认 admin123456）');
  }
  // 内存队列在多实例下会丢任务、重复执行，且重启即丢排期
  if (isProd && String(process.env.REDIS_ENABLED ?? 'false') !== 'true') {
    problems.push('生产环境必须 REDIS_ENABLED=true（内存队列重启丢任务、多实例重复执行且频率计数不跨实例）');
  }

  if (!problems.length) return;
  const text = `启动自检未通过：\n - ${problems.join('\n - ')}`;
  if (isProd) {
    console.error(`[startup] ${text}`);
    process.exit(1);
  }
  console.warn(`[startup] 开发环境告警（生产会拒绝启动）：\n - ${problems.join('\n - ')}`);
}

async function bootstrap(): Promise<void> {
  assertStartupSecurity();

  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.setGlobalPrefix('api');

  // 反向代理（Nginx / LB）后取真实客户端 IP：否则 req.ip 全是代理地址，
  // 登录限流会把所有用户当成同一来源，审计 IP 也失真。
  // 默认信任 1 层（本仓库 compose 即 Nginx 单层反代）；TRUST_PROXY=false 可关闭。
  const trustProxy = String(process.env.TRUST_PROXY ?? '1');
  if (trustProxy !== 'false' && trustProxy !== '0') {
    app.set('trust proxy', trustProxy === 'true' ? true : Number(trustProxy) || 1);
  }

  // 来源白名单：生产必须显式配置；本地开发未配置时放行以方便联调
  const corsOrigins = String(process.env.CORS_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const isProd = (process.env.NODE_ENV || '') === 'production';
  app.enableCors({
    origin: corsOrigins.length ? corsOrigins : isProd ? false : true,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['content-type', 'authorization', 'x-api-key'],
  });

  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalInterceptors(new TransformInterceptor());
  app.useGlobalFilters(new AllExceptionsFilter());

  if ((process.env.AUTH_ENABLED ?? 'true') !== 'false') {
    // 全局守卫：接口默认需登录，登录 / 健康检查 / OAuth 回调等用 @Public() 放行
    app.useGlobalGuards(new JwtAuthGuard(app.get(Reflector)));
  } else {
    console.warn('[startup] AUTH_ENABLED=false：JWT 守卫已关闭，仅限本地联调使用');
  }

  await app.listen(Number(process.env.PORT) || 3000);
}

/**
 * 兜底：进程级异常必须留痕，否则后端会「静默消失」，前端只剩一堆 500 / 连接失败。
 * unhandledRejection 只记录（保持进程存活，让 Nest 自身健康检查继续生效）；
 * uncaughtException 已是不可恢复状态，记录后退出，由编排（docker restart / supervisor）拉起。
 */
process.on('unhandledRejection', (reason: any) => {
  console.error('[unhandledRejection]', reason?.stack || String(reason));
});
process.on('uncaughtException', (err: Error) => {
  console.error('[uncaughtException]', err?.stack || String(err));
  process.exit(1);
});

void bootstrap();
