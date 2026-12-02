import 'reflect-metadata';
import { join } from 'path';
import { DataSource } from 'typeorm';

// CLI 场景没有 Nest 的 ConfigModule，这里自行加载 .env（缺失时回落系统环境变量）
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  (require as any)('dotenv').config();
} catch {
  /* 无 dotenv 依赖时直接使用环境变量 */
}

/**
 * TypeORM CLI / 迁移执行专用数据源。
 *
 * 与 API 进程的 TypeOrmModule 配置保持一致（MySQL + utf8mb4 + +08:00），
 * 但实体与迁移用文件扫描，便于在不启动 Nest 的情况下执行迁移。
 */
export const AppDataSource = new DataSource({
  type: 'mysql',
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  username: process.env.DB_USER || 'root',
  password: process.env.DB_PASS || '',
  database: process.env.DB_NAME || 'ai_social_matrix',
  charset: 'utf8mb4',
  timezone: '+08:00',
  entities: [join(__dirname, '..', '**', '*.entity.{ts,js}')],
  migrations: [join(__dirname, 'migrations', '*.{ts,js}')],
  synchronize: false,
  logging: ['error', 'warn'],
});
