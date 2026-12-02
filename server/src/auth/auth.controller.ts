import { Body, Controller, Get, Ip, Param, ParseIntPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { AuthService } from './auth.service';
import { LoginDto, CreateUserDto, UpdateUserDto } from './dto/auth.dto';
import { Public } from './decorators/public.decorator';
import { Roles } from './decorators/roles.decorator';
import { RolesGuard } from './guards/roles.guard';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { CurrentUser } from './decorators/current-user.decorator';
import type { RequestUser } from './jwt.strategy';

/**
 * 认证与组织接口：/api/auth/*
 *  - POST /api/auth/login        登录（公开）
 *  - GET  /api/auth/profile      当前用户档案 + 权限码
 *  - GET  /api/auth/roles|teams  角色与团队（下拉选项）
 *  - GET/POST/PATCH /api/auth/users  用户管理（仅管理员）
 */
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('auth')
export class AuthController {
  constructor(private readonly service: AuthService) {}

  @Public()
  @Post('login')
  login(@Body() dto: LoginDto, @Ip() ip?: string) {
    return this.service.login(dto, ip);
  }

  @Get('profile')
  profile(@CurrentUser() user?: RequestUser) {
    // 开放模式（AUTH_ENABLED=false）下守卫放行但不注入 user，
    // 这里回落到合成管理员，避免登录后拉档案直接 500（Cannot read 'userId'）。
    if (!user?.userId) return this.service.devProfile();
    return this.service.profile(user.userId);
  }

  @Get('roles')
  listRoles() {
    return this.service.listRoles();
  }

  @Get('teams')
  listTeams() {
    return this.service.listTeams();
  }

  /* ---------- 用户管理（管理员） ---------- */

  @Roles('admin')
  @Get('users')
  listUsers() {
    return this.service.listUsers();
  }

  @Roles('admin')
  @Post('users')
  createUser(@Body() dto: CreateUserDto, @CurrentUser() user: RequestUser) {
    return this.service.createUser(dto, { userId: user?.userId, userName: user?.name });
  }

  @Roles('admin')
  @Patch('users/:id')
  updateUser(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateUserDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.service.updateUser(id, dto, { userId: user?.userId, userName: user?.name });
  }
}
