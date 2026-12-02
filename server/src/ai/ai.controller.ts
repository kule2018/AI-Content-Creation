import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AiService } from './ai.service';
import { AiUsageService } from './ai-usage.service';
import { UsageQueryDto, UsageSummaryQueryDto } from './dto/usage.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Permissions } from '../auth/decorators/permissions.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { tenantScope } from '../auth/tenant';
import type { RequestUser } from '../auth/jwt.strategy';
import {
  CreateModelDto,
  CreateProviderDto,
  EditImageDto,
  GenerateImageDto,
  GenerateVideoDto,
  ImageGenerationQueryDto,
  InvokeTextDto,
  ModelQueryDto,
  TtsDto,
  UpdateModelDto,
  UpdateProviderDto,
} from './dto/ai.dto';
import { PageQueryDto } from '../common/pagination';

/**
 * AI 模型配置接口。
 * 路由分组：/api/ai/*
 *  - /api/ai/providers            服务商（渠道）管理
 *  - /api/ai/models               模型管理
 *  - /api/ai/providers/:id/test   连通性测试
 *  - /api/ai/models/:id/test      单模型试跑
 *  - /api/ai/invoke               文本生成（Prompt 模板试跑复用）
 */
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Permissions('ai')
@Controller('ai')
export class AiController {
  constructor(
    private readonly service: AiService,
    private readonly usage: AiUsageService,
  ) {}

  /* ---------- 服务商 ---------- */

  @Get('providers')
  listProviders() {
    return this.service.listProviders();
  }

  @Post('providers')
  createProvider(@Body() dto: CreateProviderDto) {
    return this.service.createProvider(dto);
  }

  @Patch('providers/:id')
  updateProvider(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateProviderDto) {
    return this.service.updateProvider(id, dto);
  }

  @Delete('providers/:id')
  removeProvider(@Param('id', ParseIntPipe) id: number) {
    return this.service.removeProvider(id);
  }

  @Post('providers/:id/test')
  testProvider(@Param('id', ParseIntPipe) id: number) {
    return this.service.testProvider(id);
  }

  /* ---------- 模型 ---------- */

  // Prompt 模板页需要模型下拉：审核员（ai-prompts）也要能读模型列表
  @Permissions('ai-prompts', 'ai')
  @Get('models')
  listModels(@Query() query: ModelQueryDto & PageQueryDto) {
    return this.service.listModels(query);
  }

  @Post('models')
  createModel(@Body() dto: CreateModelDto) {
    return this.service.createModel(dto);
  }

  @Patch('models/:id')
  updateModel(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateModelDto) {
    return this.service.updateModel(id, dto);
  }

  @Delete('models/:id')
  removeModel(@Param('id', ParseIntPipe) id: number) {
    return this.service.removeModel(id);
  }

  @Post('models/:id/test')
  testModel(@Param('id', ParseIntPipe) id: number) {
    return this.service.testModel(id);
  }

  /* ---------- 用量与成本 ---------- */

  @Get('usage/summary')
  usageSummary(@Query() query: UsageSummaryQueryDto) {
    return this.usage.summary(query);
  }

  @Get('usage/budget')
  usageBudget(@Query('teamId') teamId?: number) {
    return this.usage.budgetStatus(teamId ? Number(teamId) : undefined);
  }

  @Get('usage')
  usageList(@Query() query: UsageQueryDto) {
    return this.usage.list(query);
  }

  /* ---------- 调用 ---------- */

  @Post('invoke')
  invoke(@Body() dto: InvokeTextDto, @CurrentUser() user?: RequestUser) {
    return this.service.invoke(dto, {
      teamId: user?.teamId ?? undefined,
      scene: 'invoke',
      userId: user?.userId,
      userName: user?.name,
    });
  }

  /** 文生图（Prompt 生成封面 / 配图，OpenAI 兼容 images/generations） */
  @Post('images')
  generateImage(@Body() dto: GenerateImageDto, @CurrentUser() user?: RequestUser) {
    return this.service.generateImage(dto, {
      teamId: user?.teamId ?? undefined,
      userId: user?.userId,
      userName: user?.name,
    });
  }

  /** 图片生成历史（团队隔离） */
  @Get('images/history')
  listImageHistory(@Query() query: ImageGenerationQueryDto, @CurrentUser() user?: RequestUser) {
    return this.service.listImageGenerations({
      ...query,
      teamId: user?.role === 'admin' ? undefined : user?.teamId,
    });
  }

  /** 删除一条图片生成历史 */
  @Delete('images/history/:id')
  removeImageHistory(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.removeImageGeneration(id, {
      teamId: user?.role === 'admin' ? undefined : user?.teamId,
    });
  }

  /** 图生图（原图 + Prompt 编辑，OpenAI 兼容 images/edits） */
  @Post('images/edit')
  editImage(@Body() dto: EditImageDto, @CurrentUser() user?: RequestUser) {
    return this.service.editImage(dto, {
      teamId: user?.teamId ?? undefined,
      userId: user?.userId,
      userName: user?.name,
    });
  }

  /** 文生视频 / 图生视频（OpenAI Sora 兼容 videos/generations） */
  @Post('videos')
  generateVideo(@Body() dto: GenerateVideoDto, @CurrentUser() user?: RequestUser) {
    return this.service.generateVideo(dto, {
      teamId: user?.teamId ?? undefined,
      userId: user?.userId,
      userName: user?.name,
    });
  }

  /** 语音合成 TTS（OpenAI 兼容 audio/speech） */
  @Post('tts')
  synthesizeSpeech(@Body() dto: TtsDto, @CurrentUser() user?: RequestUser) {
    return this.service.synthesizeSpeech(dto, {
      teamId: user?.teamId ?? undefined,
      userId: user?.userId,
      userName: user?.name,
    });
  }
}
