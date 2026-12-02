import { Body, Controller, Get, Put, Query, UseGuards } from '@nestjs/common';
import { SettingsService } from './settings.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { Permissions } from '../auth/decorators/permissions.decorator';

/**
 * 系统设置：素材冷存储 / 版本清理策略。
 *
 * 注意：这个控制器此前完全没有挂守卫，未登录也能读写存储策略；补上 JWT + 权限码。
 */
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Permissions('settings')
@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get('storage')
  getStorage() {
    return this.settings.getStoragePolicy();
  }

  @Put('storage')
  setStorage(@Body() dto: any) {
    return this.settings.setStoragePolicy(dto || {});
  }

  @Get('ai-quota')
  getAiQuota(@Query('teamId') teamId?: number) {
    return this.settings.getAiQuota(teamId);
  }

  @Put('ai-quota')
  setAiQuota(@Body() dto: any) {
    return this.settings.setAiQuota(dto || {});
  }
}
