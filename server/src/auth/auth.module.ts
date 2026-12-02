import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthService } from './auth.service';
import { TeamsService } from './teams.service';
import { AuthController } from './auth.controller';
import { JwtStrategy, resolveJwtSecret } from './jwt.strategy';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { PermissionsGuard } from './guards/permissions.guard';
import { User } from './entities/user.entity';
import { Team } from './entities/team.entity';
import { Role } from './entities/role.entity';
import { AuditModule } from '../common/audit/audit.module';
import { AuditController } from '../common/audit/audit.controller';

/**
 * 认证与组织模块：登录签发、档案与权限下发、用户 / 角色 / 团队管理、审计检索。
 * 对外导出 JwtAuthGuard / RolesGuard，供全局注册或其他模块按需使用。
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([User, Team, Role]),
    AuditModule,
    PassportModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        // 与校验侧共用同一套密钥解析规则，避免签发与校验用到不同密钥
        secret: resolveJwtSecret(config),
        signOptions: { expiresIn: config.get<string>('JWT_EXPIRES_IN') || '8h' },
      }),
    }),
  ],
  controllers: [AuthController, AuditController],
  providers: [AuthService, TeamsService, JwtStrategy, JwtAuthGuard, RolesGuard, PermissionsGuard],
  // 导出 JwtModule：WebSocket 网关需要在握手阶段校验 JWT
  // 导出 JwtStrategy：网关握手时复用其「回查用户状态」的校验，停用账号不能继续收实时消息
  exports: [AuthService, TeamsService, JwtStrategy, JwtAuthGuard, RolesGuard, PermissionsGuard, JwtModule],
})
export class AuthModule {}
