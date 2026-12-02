import { join } from 'path';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

/**
 * 数据库模块：API 进程与 Worker 进程共用同一份连接配置，
 * 抽出来避免两份 forRootAsync 配置漂移。
 *
 * 表结构策略：
 *  - 开发环境默认 synchronize=true，改实体即生效，方便调试；
 *  - 生产环境默认 false，通过 `npm run migration:run` 执行 `src/database/migrations` 下的迁移；
 *  - 需要启动时自动执行迁移可设 DB_MIGRATIONS_RUN=true（单实例部署适用）。
 */
@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const env = config.get<string>('NODE_ENV') || 'development';
        const syncDefault = env !== 'production' ? 'true' : 'false';
        return {
          type: 'mysql' as const,
          host: config.get<string>('DB_HOST') || '127.0.0.1',
          port: Number(config.get<string>('DB_PORT') || 3306),
          username: config.get<string>('DB_USER') || 'root',
          password: config.get<string>('DB_PASS') || '',
          database: config.get<string>('DB_NAME') || 'ai_social_matrix',
          charset: 'utf8mb4',
          timezone: '+08:00',
          autoLoadEntities: true,
          synchronize: (config.get<string>('DB_SYNC') ?? syncDefault) === 'true',
          migrations: [join(__dirname, 'database', 'migrations', '*{.ts,.js}')],
          migrationsRun: (config.get<string>('DB_MIGRATIONS_RUN') || 'false') === 'true',
          // 连接池与超时：Docker/远程 MySQL 偶发慢连接时，宁可快速报错也不要把请求挂住再 500
          // DB_POOL_MAX：并发连接上限；DB_ACQUIRE_TIMEOUT：取连接的最长等待时间（毫秒）
          extra: {
            connectionLimit: Number(config.get<string>('DB_POOL_MAX') || 10),
            waitForConnections: true,
            queueLimit: 0,
            connectTimeout: Number(config.get<string>('DB_CONNECT_TIMEOUT') || 10_000),
          },
          acquire: Number(config.get<string>('DB_ACQUIRE_TIMEOUT') || 30_000),
          // 只打错误与慢查询，避免开发日志被 SQL 淹没
          logging: ['error', 'warn'],
          maxQueryExecutionTime: Number(config.get<string>('DB_SLOW_QUERY_MS') || 2_000),
        };
      },
    }),
  ],
})
export class DatabaseModule {}
