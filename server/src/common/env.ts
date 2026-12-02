import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config as loadDotenv } from 'dotenv';

let loaded = false;

/**
 * 把 server/.env 加载进 process.env（幂等，只执行一次）。
 *
 * 为什么必须单独加载：`@nestjs/config` 只把 .env 解析进 ConfigService，
 * 不会写回 process.env；而 main.ts / worker.ts 里的启动开关
 * （AUTH_ENABLED、PORT、REDIS_ENABLED、JWT_SECRET / APP_SECRET 启动校验）
 * 是直接读 process.env 的，导致 .env 中这些值长期不生效。
 * 典型表现：`AUTH_ENABLED=false` 关不掉全局 JWT 守卫，本地开放模式下所有接口 401。
 *
 * 兼容两种启动方式：
 *  - 从 server 目录：`node dist/main`  → cwd/.env
 *  - 从仓库根目录：`node server/dist/main` → `__dirname/../../.env`
 */
export function loadEnvFiles(): void {
  if (loaded) return;
  loaded = true;

  const candidates = [resolve(process.cwd(), '.env'), resolve(__dirname, '../../.env')];
  for (const file of candidates) {
    if (existsSync(file)) {
      loadDotenv({ path: file });
      return;
    }
  }
}
