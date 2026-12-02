import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { KnowledgeService } from './knowledge.service';
import {
  CreateKnowledgeDto,
  KnowledgeQueryDto,
  MatchKnowledgeDto,
  UpdateKnowledgeDto,
} from './dto/knowledge.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { Permissions } from '../auth/decorators/permissions.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { tenantScope } from '../auth/tenant';
import type { RequestUser } from '../auth/jwt.strategy';

/**
 * 品牌知识库接口：/api/knowledge/*
 *  - GET    /api/knowledge          列表（团队 / 类型 / 关键字）
 *  - POST   /api/knowledge          新增
 *  - PATCH  /api/knowledge/:id      修改
 *  - DELETE /api/knowledge/:id      删除
 *  - GET    /api/knowledge/match    匹配测试（看某段文案会引用哪些知识）
 */
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Permissions('create')
@Controller('knowledge')
export class KnowledgeController {
  constructor(private readonly service: KnowledgeService) {}

  @Get('match')
  match(@Query() dto: MatchKnowledgeDto, @CurrentUser() user?: RequestUser) {
    return this.service.match(tenantScope(user, dto.teamId), dto.text, dto.limit ?? 3);
  }

  @Get('similar')
  similar(
    @Query() dto: { q: string; topK?: number; teamId?: number },
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.similar(dto.q || '', Number(dto.topK) || 5, tenantScope(user, dto.teamId));
  }

  @Get()
  list(@Query() query: KnowledgeQueryDto, @CurrentUser() user?: RequestUser) {
    return this.service.list({ ...query, teamId: tenantScope(user, query.teamId) });
  }

  @Roles('admin', 'operator', 'reviewer')
  @Post()
  create(@Body() dto: CreateKnowledgeDto, @CurrentUser() user?: RequestUser) {
    return this.service.create(
      { ...dto, teamId: dto.teamId ?? user?.teamId ?? undefined },
      { userId: user?.userId, userName: user?.name },
    );
  }

  @Roles('admin', 'operator', 'reviewer')
  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateKnowledgeDto, @CurrentUser() user?: RequestUser) {
    return this.service.update(id, dto, { userId: user?.userId, userName: user?.name });
  }

  @Roles('admin', 'operator')
  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.remove(id, { userId: user?.userId, userName: user?.name });
  }
}
