import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { AssetsService } from './assets.service';
import { AdaptAssetDto, UpdateAssetDto } from './dto/asset.dto';
import { BatchIdsDto } from '../common/dto/batch.dto';
import { PageQueryDto } from '../common/pagination';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { Permissions } from '../auth/decorators/permissions.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { tenantScope } from '../auth/tenant';
import type { RequestUser } from '../auth/jwt.strategy';

/**
 * 素材中心接口：/api/assets/*
 *  - GET   /api/assets           列表（默认排除回收站；status=deleted 查回收站）
 *  - GET   /api/assets/overview  概览统计（必须声明在 :id 之前）
 *  - POST  /api/assets/upload    上传（multipart，字段名 file）
 *  - POST  /api/assets/:id/versions  上传新版本
 *  - POST  /api/assets/:id/rollback   回滚版本
 *  - POST  /api/assets/:id/adapt      平台适配预处理
 *  - POST  /api/assets/:id/restore    从回收站恢复
 *  - DELETE /api/assets/:id           软删（进回收站）
 *  - DELETE /api/assets/:id/purge     彻底删除（连对象存储文件一起删）
 *  - GET   /api/assets/:id/raw        原始文件流（预览 / 下载）
 */
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Permissions('assets')
@Controller('assets')
export class AssetsController {
  constructor(private readonly service: AssetsService) {}

  @Get('overview')
  overview(@CurrentUser() user?: RequestUser) {
    return this.service.overview(user);
  }

  @Get('tags')
  tags(@Query() query: { teamId?: number }, @CurrentUser() user?: RequestUser) {
    return this.service.tagsCloud(tenantScope(user, query.teamId));
  }

  /** 冷存储概览：分层计数 / 总容量 / 最近一次策略执行结果 */
  @Get('storage/stats')
  storageStats(@CurrentUser() user?: RequestUser) {
    return this.service.storageStats(user);
  }

  /** 立即执行冷存储与版本清理策略（定时任务相同链路） */
  @Post('storage/apply')
  applyStoragePolicy(@CurrentUser() user?: RequestUser) {
    return this.service.applyStoragePolicy({ userId: user?.userId, userName: user?.name });
  }

  /** 批量移入回收站 */
  @Post('batch/soft-delete')
  batchSoftDelete(@Body() dto: BatchIdsDto, @CurrentUser() user?: RequestUser) {
    return this.service.batchSoftDelete(dto.ids, { userId: user?.userId, userName: user?.name }, user);
  }

  /** 批量恢复（回收站 → 素材库） */
  @Post('batch/restore')
  batchRestore(@Body() dto: BatchIdsDto, @CurrentUser() user?: RequestUser) {
    return this.service.batchRestore(dto.ids, { userId: user?.userId, userName: user?.name }, user);
  }

  /** 批量彻底删除（连对象存储文件一起移除，不可撤销） */
  @Post('batch/purge')
  batchPurge(@Body() dto: BatchIdsDto, @CurrentUser() user?: RequestUser) {
    return this.service.batchPurge(dto.ids, { userId: user?.userId, userName: user?.name }, user);
  }

  @Get()
  list(
    @Query() query: PageQueryDto & { type?: string; source?: string; status?: string; tier?: string; teamId?: number },
    @CurrentUser() user?: RequestUser,
  ) {
    // 团队归属只认 JWT，非管理员传 ?teamId= 无效
    return this.service.list({ ...query, teamId: tenantScope(user, query.teamId) });
  }

  @Post('upload')
  @UseInterceptors(FileInterceptor('file'))
  upload(
    @UploadedFile() file: any,
    @Body() body: any,
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.upload(
      file,
      {
        // 素材归属只认 JWT：不能把素材上传到别的团队
        teamId: tenantScope(user, body?.teamId),
        source: body?.source || 'upload',
        tags: body?.tags ? String(body.tags).split(',').filter(Boolean) : undefined,
        sourceTaskId: body?.sourceTaskId ? Number(body.sourceTaskId) : undefined,
        modelName: body?.modelName,
        name: body?.name,
        createdBy: user?.name,
      },
      { userId: user?.userId, userName: user?.name },
    );
  }

  @Get(':id')
  detail(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.detail(id, user);
  }

  @Get(':id/raw')
  async raw(@Param('id', ParseIntPipe) id: number, @Res() res: Response, @CurrentUser() user?: RequestUser) {
    const { buffer, mimeType, name } = await this.service.raw(id, user);
    res.setHeader('content-type', mimeType);
    res.setHeader('content-disposition', `inline; filename*=UTF-8''${encodeURIComponent(name)}`);
    res.send(buffer);
  }

  /**
   * 对外公开的素材下载通道：平台 / CSP 拉取素材二进制走这里（无需登录）。
   * 用于把素材变成「平台可拉取 URL」——发布前由存储层生成
   * `${APP_PUBLIC_URL}/api/assets/raw?key=...` 交给平台。
   * 注：key 为 randomUUID 不可猜测；生产建议配合签名 / 限流，或改用 S3 公开桶 + CDN。
   */
  @Public()
  @Get('raw')
  async rawByKey(@Query('key') key: string, @Res() res: Response) {
    if (!key) throw new BadRequestException('缺少 key 参数');
    const { buffer, mimeType, name } = await this.service.rawByKey(key);
    res.setHeader('content-type', mimeType);
    res.setHeader('content-disposition', `inline; filename*=UTF-8''${encodeURIComponent(name)}`);
    res.send(buffer);
  }

  @Get(':id/versions')
  listVersions(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.listVersions(id, user);
  }

  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateAssetDto, @CurrentUser() user?: RequestUser) {
    return this.service.update(id, dto, { userId: user?.userId, userName: user?.name }, user);
  }

  @Post(':id/versions')
  @UseInterceptors(FileInterceptor('file'))
  addVersion(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: any,
    @Body() body: any,
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.addVersion(id, file, body?.changeNote, { userId: user?.userId, userName: user?.name }, user);
  }

  @Post(':id/rollback')
  rollback(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { versionId: number },
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.rollbackVersion(id, Number(body.versionId), { userId: user?.userId, userName: user?.name }, user);
  }

  @Post(':id/adapt')
  adapt(@Param('id', ParseIntPipe) id: number, @Body() dto: AdaptAssetDto, @CurrentUser() user?: RequestUser) {
    return this.service.adapt(id, dto, { userId: user?.userId, userName: user?.name }, user);
  }

  /** 图片多尺寸派生（1:1 / 3:4 / 16:9 / 9:16） */
  @Post(':id/derive')
  derive(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { sizes?: string[] },
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.derive(id, body?.sizes || [], { userId: user?.userId, userName: user?.name }, user);
  }

  /** 视频转码（分辨率 / 码率 + 抽封面） */
  @Post(':id/transcode')
  transcode(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { width?: number; height?: number; bitrateKbps?: number },
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.transcode(id, body || {}, { userId: user?.userId, userName: user?.name }, user);
  }

  /** 模板海报：以素材为底图叠加标题/副标题并输出新素材 */
  @Post(':id/poster')
  poster(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { title?: string; subtitle?: string; width?: number; height?: number },
    @CurrentUser() user?: RequestUser,
  ) {
    return this.service.renderPoster(id, body || {}, { userId: user?.userId, userName: user?.name }, user);
  }

  @Delete(':id')
  softDelete(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.softDelete(id, { userId: user?.userId, userName: user?.name }, user);
  }

  @Post(':id/restore')
  restore(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.restore(id, { userId: user?.userId, userName: user?.name }, user);
  }

  @Delete(':id/purge')
  purge(@Param('id', ParseIntPipe) id: number, @CurrentUser() user?: RequestUser) {
    return this.service.purge(id, { userId: user?.userId, userName: user?.name }, user);
  }
}
