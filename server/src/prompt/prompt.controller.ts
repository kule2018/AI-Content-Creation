import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { PromptService } from './prompt.service';
import { CreateTemplateDto, RenderDto, RollbackDto, TestTemplateDto, UpdateTemplateDto } from './dto/prompt.dto';
import { PageQueryDto } from '../common/pagination';
import { Permissions } from '../auth/decorators/permissions.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RolesGuard } from '../auth/guards/roles.guard';

/**
 * Prompt 模板接口：/api/prompts/*
 *  - GET    /api/prompts              列表
 *  - GET    /api/prompts/:id          详情（含版本历史）
 *  - POST   /api/prompts/render       变量渲染（不调模型）
 *  - POST   /api/prompts/test         渲染 + 调模型试跑
 *  - POST   /api/prompts/:id/rollback 回滚到历史版本
 */
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
// 审核员持有 ai-prompts（只读/管理 Prompt 模板），AI 管理员持有 ai；两者都放行
@Permissions('ai-prompts', 'ai')
@Controller('prompts')
export class PromptController {
  constructor(private readonly service: PromptService) {}

  @Get()
  list(@Query() query: PageQueryDto & { scene?: string; platform?: string; status?: string }) {
    return this.service.list(query);
  }

  @Get(':id')
  detail(@Param('id', ParseIntPipe) id: number) {
    return this.service.detail(id);
  }

  @Post()
  create(@Body() dto: CreateTemplateDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateTemplateDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.service.remove(id);
  }

  // 注意：/render、/test 必须声明在 /:id 之后也能命中（Nest 按声明顺序匹配，
  // 这里用的是不同 HTTP 方法与路径前缀，/render 是 POST 而 /:id 是 GET，不冲突）
  @Post('render')
  render(@Body() dto: RenderDto) {
    return this.service.render(dto);
  }

  @Post('test')
  test(@Body() dto: TestTemplateDto) {
    return this.service.test(dto);
  }

  @Post(':id/rollback')
  rollback(@Param('id', ParseIntPipe) id: number, @Body() dto: RollbackDto) {
    return this.service.rollback(id, dto.versionId, undefined);
  }
}
