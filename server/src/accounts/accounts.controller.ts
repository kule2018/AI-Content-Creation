import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AccountsService } from './accounts.service';
import { OAuthService } from './oauth.service';
import { CreateAccountDto, RotateCredentialDto, UpdateAccountDto } from './dto/account.dto';
import { BatchIdsDto } from '../common/dto/batch.dto';
import { PageQueryDto } from '../common/pagination';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { Permissions } from '../auth/decorators/permissions.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { tenantScope } from '../auth/tenant';
import type { RequestUser } from '../auth/jwt.strategy';

/**
 * 矩阵账号接口：/api/accounts/*
 *  - GET    /api/accounts            列表（平台 / 状态 / 团队 / 关键字筛选）
 *  - GET    /api/accounts/health     健康度看板聚合（必须声明在 :id 之前）
 *  - POST   /api/accounts/:id/check  健康检查（重算健康分）
 *  - POST   /api/accounts/:id/rotate 凭证轮换（仅管理员）
 *  - POST   /api/accounts/:id/oauth/start    发起 OAuth 授权（管理员）
 *  - POST   /api/accounts/:id/oauth/exchange 粘贴授权码完成绑定（管理员）
 *  注：OAuth 回调在独立的 OAuthController（无 JWT 守卫），见 accounts/oauth.controller.ts。
 */
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Permissions('accounts')
@Controller('accounts')
export class AccountsController {
  constructor(
    private readonly service: AccountsService,
    private readonly oauth: OAuthService,
  ) {}

  @Get('health')
  healthOverview(@Query() query: { teamId?: number }, @CurrentUser() user?: RequestUser) {
    // 健康看板含账号数量与到期时间，必须按团队隔离
    return this.service.healthOverview(tenantScope(user, query?.teamId));
  }

  @Get()
  list(
    @Query() query: PageQueryDto & { platform?: string; status?: string; teamId?: number },
    @CurrentUser() user?: RequestUser,
  ) {
    // 团队归属只认 JWT，非管理员传 ?teamId= 无效
    return this.service.list({ ...query, teamId: tenantScope(user, query.teamId) });
  }

  @Get(':id')
  detail(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.detail(id, user);
  }

  @Post()
  create(@Body() dto: CreateAccountDto, @CurrentUser() user?: RequestUser) {
    // 账号归属只认 JWT：不能把账号建到别的团队去
    return this.service.create({ ...dto, teamId: tenantScope(user, dto.teamId) ?? null }, {
      userId: user?.userId,
      userName: user?.name,
    });
  }

  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateAccountDto,
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.update(id, dto, { userId: user?.userId, userName: user?.name }, user);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.remove(id, { userId: user?.userId, userName: user?.name }, user);
  }

  /** 批量删除矩阵账号（单条失败返回明细，不影响其余） */
  @Post('batch')
  batchRemove(@Body() dto: BatchIdsDto, @CurrentUser() user?: RequestUser) {
    return this.service.batchRemove(dto.ids, { userId: user?.userId, userName: user?.name }, user);
  }

  @Post(':id/check')
  check(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.check(id, { userId: user?.userId, userName: user?.name }, user);
  }

  @Roles('admin')
  @Post(':id/rotate')
  rotate(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RotateCredentialDto,
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.rotate(id, dto, { userId: user?.userId, userName: user?.name });
  }

  /** 发起 OAuth：返回平台授权地址，前端跳转过去即可 */
  @Roles('admin')
  @Post(':id/oauth/start')
  startOAuth(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.oauth.start(id, { userId: user?.userId, userName: user?.name });
  }

  /** 手动绑定：没有公网回调域名时，把平台返回的 code 贴回来完成绑定 */
  @Roles('admin')
  @Post(':id/oauth/exchange')
  exchangeOAuth(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: { code?: string },
    @CurrentUser() user?: RequestUser,
  ) {
    return this.oauth.exchange(id, dto?.code || '', { userId: user?.userId, userName: user?.name });
  }

  /**
   * 手动触发一次令牌续期（运维排查 / 授权后立即验证）。
   * 与定时任务是同一条路径：只处理 OAuth 授权且剩余有效期不足 aheadMinutes 的账号。
   */
  @Roles('admin')
  @Post('oauth/refresh')
  refreshOAuth(@Query('aheadMinutes') aheadMinutes?: string) {
    const ahead = Number(aheadMinutes);
    return this.oauth.refreshExpiring({ aheadMinutes: Number.isFinite(ahead) && ahead > 0 ? ahead : undefined });
  }
}
