import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { RequestUser } from '../auth/jwt.strategy';
import { SearchService } from './search.service';
import { SearchQueryDto } from './dto/search.dto';

/**
 * 全局搜索 / 统一标签接口：/api/search/*
 *  - GET /api/search       跨素材 / 内容 / 选题的全局检索
 *  - GET /api/search/tags  统一标签云（按类型聚合）
 *
 * 未标注 @Permissions：按 RBAC 约定对所有已登录用户放行，仅做租户隔离。
 */
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Controller('search')
export class SearchController {
  constructor(private readonly service: SearchService) {}

  @Get()
  search(@Query() dto: SearchQueryDto, @CurrentUser() user?: RequestUser) {
    return this.service.search(dto, user);
  }

  @Get('tags')
  tags(@Query('teamId') teamId?: string, @CurrentUser() user?: RequestUser) {
    return this.service.tagsCloud(teamId, user);
  }
}
