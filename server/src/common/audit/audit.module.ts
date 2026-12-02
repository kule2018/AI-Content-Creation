import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditService } from './audit.service';
import { AuditInterceptor } from './audit.interceptor';
import { AuditLog } from './audit-log.entity';

/**
 * 审计模块（全局）：
 *  - AuditService 全局可注入，业务模块随时写日志；
 *  - AuditInterceptor 注册为全局拦截器，自动为写操作留痕；
 *  - 检索入口 AuditController 挂在 AuthModule（需要登录态与管理员角色）。
 *
 * 注意：本模块不反向依赖 AuthModule，避免出现全局模块的循环初始化。
 */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([AuditLog])],
  providers: [AuditService, { provide: APP_INTERCEPTOR, useClass: AuditInterceptor }],
  exports: [AuditService],
})
export class AuditModule {}
