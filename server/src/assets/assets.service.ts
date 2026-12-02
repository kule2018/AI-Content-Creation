import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { execFile } from 'child_process';
import { randomUUID } from 'crypto';
import { readFile, unlink, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { promisify } from 'util';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, In, Repository } from 'typeorm';
import { Asset } from './entities/asset.entity';
import { AssetVersion } from './entities/asset-version.entity';
import { AdaptAssetDto, UpdateAssetDto } from './dto/asset.dto';
import { StorageService } from './storage/storage.service';
import { SettingsService } from '../settings/settings.service';
import { AuditService } from '../common/audit/audit.service';
import { TeamsService } from '../auth/teams.service';
import { assertTeam } from '../auth/tenant';
import { PageQueryDto, toPageResult, toSkipTake } from '../common/pagination';
import type { RequestUser } from '../auth/jwt.strategy';

/** 单文件体积上限：200MB */
const MAX_SIZE = 200 * 1024 * 1024;

/** 上传文件结构（兼容 multer 的 Express.Multer.File） */
export interface UploadFile {
  buffer: Buffer;
  originalname: string;
  mimetype?: string;
  size?: number;
}

/**
 * 素材中心服务。
 * 关键点：
 *  1) AI 生成与人工上传走同一个入库口，生成结果自动写库，不会被后处理丢弃；
 *  2) 版本快照：每次上传新版本都留痕，可回滚；
 *  3) 软删进回收站，超期或手动 purge 才真正删除对象存储文件；
 *  4) 平台适配预处理只登记规格（ratio / bitrate / 封面候选），真实转码由 Worker 执行，
 *     接口语义与后续接入转码 Worker 时保持一致。
 */
@Injectable()
export class AssetsService {
  private readonly logger = new Logger(AssetsService.name);

  constructor(
    @InjectRepository(Asset) private readonly repo: Repository<Asset>,
    @InjectRepository(AssetVersion) private readonly verRepo: Repository<AssetVersion>,
    private readonly storage: StorageService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly teams: TeamsService,
  ) {}

  /* ==================== 列表 / 详情 ==================== */

  async list(query: PageQueryDto & { type?: string; source?: string; status?: string; tier?: string; teamId?: number }) {
    const qb = this.repo.createQueryBuilder('a');
    if (query.keyword) {
      qb.andWhere(
        new Brackets((w) => {
          w.where('a.name LIKE :kw', { kw: `%${query.keyword}%` }).orWhere('a.tags LIKE :kw', {
            kw: `%${query.keyword}%`,
          });
        }),
      );
    }
    if (query.type) qb.andWhere('a.type = :t', { t: query.type });
    if (query.source) qb.andWhere('a.source = :s', { s: query.source });
    if (query.tier) qb.andWhere('a.tier = :ti', { ti: query.tier });
    if (query.status) qb.andWhere('a.status = :st', { st: query.status });
    else qb.andWhere('a.status <> :del', { del: 'deleted' });
    // 多租户：父团队可见自身与全部子孙团队的数据
    if (query.teamId) {
      const tids = await this.teams.scopeIds(Number(query.teamId));
      qb.andWhere('a.teamId IN (:...tids)', { tids });
    }

    const { skip, take } = toSkipTake(query);
    const [rows, total] = await qb.orderBy('a.id', 'DESC').skip(skip).take(take).getManyAndCount();
    return toPageResult(rows.map((r) => this.toView(r)), total, query);
  }

  async detail(id: number, user?: RequestUser) {
    const row = await this.findAccessible(id, user);
    return this.toView(row);
  }

  /**
   * 统一取素材 + 租户校验（IDOR 防护）。
   * 详情 / 版本 / 转码 / 派生 / 删除等所有按 ID 操作的入口都必须经过这里。
   */
  private async findAccessible(id: number, user?: RequestUser, message = '无权访问其他团队的素材'): Promise<Asset> {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('素材不存在');
    await assertTeam(user, row.teamId, this.teams, message);
    return row;
  }

  /** 概览：类型 / 来源分布、总容量、适配状态、回收站数量（按租户收敛） */
  async overview(user?: RequestUser) {
    const scopeTeamId = user?.role === 'admin' ? undefined : user?.teamId;
    const rows = scopeTeamId
      ? await this.repo.find({ where: { teamId: In(await this.teams.scopeIds(Number(scopeTeamId))) } })
      : await this.repo.find();
    const byType: Record<string, number> = {};
    const bySource: Record<string, number> = {};
    let totalBytes = 0;
    let readyCount = 0;
    for (const r of rows) {
      byType[r.type] = (byType[r.type] || 0) + 1;
      bySource[r.source] = (bySource[r.source] || 0) + 1;
      totalBytes += Number(r.sizeBytes || 0);
      const ready = this.parseJson<Record<string, boolean>>(r.platformReady) || {};
      if (Object.values(ready).some(Boolean)) readyCount += 1;
    }
    return {
      total: rows.length,
      active: rows.filter((r) => r.status === 'active').length,
      deleted: rows.filter((r) => r.status === 'deleted').length,
      totalBytes,
      byType,
      bySource,
      readyCount,
    };
  }

  /* ==================== 上传 / 新版本 ==================== */

  /**
   * 上传素材（人工上传与 AI 生成共用的入库口）。
   * @param file 文件
   * @param meta 附加信息：teamId / source / tags / sourceTaskId / modelName / createdBy
   */
  async upload(
    file: UploadFile,
    meta: { teamId?: number; source?: string; tags?: string[]; sourceTaskId?: number; modelName?: string; createdBy?: string; name?: string },
    operator?: { userId?: number; userName?: string },
  ) {
    if (!file?.buffer) throw new BadRequestException('未收到文件');
    if ((file.buffer.length || 0) > MAX_SIZE) throw new BadRequestException('单文件不能超过 200MB');

    const key = this.storage.keyOf(file.originalname || 'file');
    await this.storage.put(file.buffer, key, file.mimetype);

    const entity = this.repo.create({
      teamId: meta.teamId ?? null,
      name: meta.name || file.originalname || '未命名素材',
      type: this.guessType(file.mimetype, file.originalname),
      storageKey: key,
      mimeType: file.mimetype || null,
      sizeBytes: file.buffer.length,
      tags: meta.tags?.length ? JSON.stringify(meta.tags) : null,
      source: meta.source || 'upload',
      platformReady: JSON.stringify({}),
      sourceTaskId: meta.sourceTaskId ?? null,
      modelName: meta.modelName ?? null,
      status: 'active',
      metadata: JSON.stringify({ originalName: file.originalname || null }),
      createdBy: meta.createdBy || operator?.userName || null,
    });
    const saved = await this.repo.save(entity);

    await this.verRepo.save(
      this.verRepo.create({
        assetId: saved.id,
        version: 1,
        storageKey: key,
        sizeBytes: saved.sizeBytes,
        changeNote: meta.source === 'ai' ? 'AI 生成初版' : '首次上传',
        createdBy: entity.createdBy,
      }),
    );

    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'asset.upload',
      targetType: 'asset',
      targetId: saved.id,
      detail: { name: saved.name, source: saved.source, sizeBytes: saved.sizeBytes },
    });
    return this.toView(saved);
  }

  /** 上传新版本：新文件成为当前版本，旧文件留在版本历史里 */
  async addVersion(
    id: number,
    file: UploadFile,
    changeNote: string,
    operator?: { userId?: number; userName?: string },
    user?: RequestUser,
  ) {
    const asset = await this.findAccessible(id, user, '无权修改其他团队的素材');
    if (!file?.buffer) throw new BadRequestException('未收到文件');
    if ((file.buffer.length || 0) > MAX_SIZE) throw new BadRequestException('单文件不能超过 200MB');

    const key = this.storage.keyOf(file.originalname || 'file');
    await this.storage.put(file.buffer, key, file.mimetype);

    const last = await this.verRepo.find({ where: { assetId: id }, order: { version: 'DESC' }, take: 1 });
    const nextVersion = (last[0]?.version || 0) + 1;
    await this.verRepo.save(
      this.verRepo.create({
        assetId: id,
        version: nextVersion,
        storageKey: key,
        sizeBytes: file.buffer.length,
        changeNote: changeNote || `版本 v${nextVersion}`,
        createdBy: operator?.userName,
      }),
    );

    asset.storageKey = key;
    asset.sizeBytes = file.buffer.length;
    asset.mimeType = file.mimetype || asset.mimeType;
    const saved = await this.repo.save(asset);

    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'asset.version.add',
      targetType: 'asset',
      targetId: id,
      detail: { version: nextVersion, changeNote },
    });
    return this.toView(saved);
  }

  async listVersions(id: number, user?: RequestUser) {
    await this.findAccessible(id, user);
    return this.verRepo.find({ where: { assetId: id }, order: { version: 'DESC' } });
  }

  /** 回滚到指定版本（不删除任何文件，只把当前指针切回去） */
  async rollbackVersion(
    id: number,
    versionId: number,
    operator?: { userId?: number; userName?: string },
    user?: RequestUser,
  ) {
    const asset = await this.findAccessible(id, user, '无权修改其他团队的素材');
    const ver = await this.verRepo.findOne({ where: { id: versionId, assetId: id } });
    if (!ver) throw new NotFoundException('版本不存在');
    asset.storageKey = ver.storageKey;
    asset.sizeBytes = ver.sizeBytes;
    const saved = await this.repo.save(asset);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'asset.rollback',
      targetType: 'asset',
      targetId: id,
      detail: { version: ver.version },
    });
    return this.toView(saved);
  }

  /* ==================== 编辑 / 删除 ==================== */

  async update(
    id: number,
    dto: UpdateAssetDto,
    operator?: { userId?: number; userName?: string },
    user?: RequestUser,
  ) {
    const asset = await this.findAccessible(id, user, '无权修改其他团队的素材');
    if (dto.name !== undefined) asset.name = dto.name;
    if (dto.tags !== undefined) asset.tags = dto.tags?.length ? JSON.stringify(dto.tags) : null;
    if (dto.platformReady !== undefined) asset.platformReady = JSON.stringify(dto.platformReady || {});
    if (dto.metadata !== undefined) {
      asset.metadata = JSON.stringify({ ...(this.parseJson(asset.metadata) || {}), ...(dto.metadata || {}) });
    }
    if (dto.teamId !== undefined) asset.teamId = dto.teamId;
    const saved = await this.repo.save(asset);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'asset.update',
      targetType: 'asset',
      targetId: id,
      detail: { name: dto.name, tags: dto.tags },
    });
    return this.toView(saved);
  }

  /** 软删：进回收站，文件仍保留 */
  async softDelete(id: number, operator?: { userId?: number; userName?: string }, user?: RequestUser) {
    const asset = await this.findAccessible(id, user, '无权删除其他团队的素材');
    asset.status = 'deleted';
    await this.repo.save(asset);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'asset.delete',
      targetType: 'asset',
      targetId: id,
      detail: { name: asset.name },
    });
    return { id };
  }

  async restore(id: number, operator?: { userId?: number; userName?: string }, user?: RequestUser) {
    const asset = await this.findAccessible(id, user, '无权恢复其他团队的素材');
    asset.status = 'active';
    await this.repo.save(asset);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'asset.restore',
      targetType: 'asset',
      targetId: id,
    });
    return this.toView(asset);
  }

  /**
   * 回收站清理（定时任务调用）：物理删除软删且超过保留期的素材。
   * 回收站只做软删是为了「误删可恢复」，超过保留期后由定时任务真正释放对象存储。
   */
  async purgeExpiredTrash(days = 30): Promise<{ purged: number; failed: number }> {
    const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const expired = await this.repo
      .createQueryBuilder('a')
      .where('a.status = :s', { s: 'deleted' })
      .andWhere('a.updatedAt < :cutoff', { cutoff })
      .getMany();
    let purged = 0;
    let failed = 0;
    for (const asset of expired) {
      try {
        // 系统定时任务无登录态：以「平台管理员」身份执行，不受租户限制
        await this.purge(asset.id, { userName: '系统定时任务' }, { role: 'admin' } as any);
        purged += 1;
      } catch (e: any) {
        failed += 1;
        this.logger.warn(`回收站清理：素材 ${asset.id} 删除失败：${e?.message || e}`);
      }
    }
    this.logger.log(`回收站清理：保留期 ${days} 天，本次清理 ${purged} 个，失败 ${failed} 个`);
    return { purged, failed };
  }

  /* ==================== 冷存储 / 版本清理策略 ==================== */

  /**
   * 应用冷存储与版本清理策略（定时任务 + 手动触发共用）。
   * 三步独立执行，单步失败不阻断其余步骤，结果汇总成报告并落库供前端展示：
   *  1) 长期未访问且未进回收站的热素材 → 转 cold（本地驱动真实搬运文件到 cold/ 前缀）；
   *  2) 单素材版本数超过 keepVersions → 清理最旧版本（连同对象存储文件）；
   *  3) 回收站超过 autoCleanupDays 天的素材 → 彻底删除（沿用 purgeExpiredTrash）。
   */
  async applyStoragePolicy(operator?: { userId?: number; userName?: string }): Promise<any> {
    const policy = await this.settings.getStoragePolicy();
    const report = {
      startedAt: new Date().toISOString(),
      coldMoved: 0,
      versionsPurged: 0,
      trashPurged: 0,
      errors: [] as string[],
    };

    // 1) 转冷存储
    try {
      const days = Math.max(1, Number(policy.coldStorageAfterDays) || 90);
      const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
      const candidates = await this.repo
        .createQueryBuilder('a')
        .where('a.status = :s', { s: 'active' })
        .andWhere('a.tier = :t', { t: 'hot' })
        .andWhere(
          '(a.lastAccessedAt < :cutoff OR (a.lastAccessedAt IS NULL AND a.createdAt < :cutoff))',
          { cutoff },
        )
        .getMany();
      for (const a of candidates) {
        try {
          const newKey = await this.storage.relocateToCold(a.storageKey);
          a.tier = 'cold';
          a.coldAt = new Date();
          if (newKey !== a.storageKey) a.storageKey = newKey;
          await this.repo.save(a);
          report.coldMoved += 1;
        } catch (e: any) {
          report.errors.push(`素材 ${a.id} 转冷失败：${e?.message || e}`);
        }
      }
    } catch (e: any) {
      report.errors.push(`冷存储扫描失败：${e?.message || e}`);
    }

    // 2) 版本保留上限
    try {
      const keep = Math.max(1, Number(policy.keepVersions) || 5);
      const assets = await this.repo.createQueryBuilder('a').where('a.status <> :s', { s: 'deleted' }).getMany();
      for (const a of assets) {
        const vers = await this.verRepo.find({ where: { assetId: a.id }, order: { version: 'DESC' } });
        if (vers.length > keep) {
          const remove = vers.slice(keep); // 保留最新的 keep 个
          for (const v of remove) {
            try {
              await this.storage.remove(v.storageKey).catch(() => undefined);
              await this.verRepo.delete(v.id);
              report.versionsPurged += 1;
            } catch (e: any) {
              report.errors.push(`素材 ${a.id} 版本 ${v.id} 清理失败：${e?.message || e}`);
            }
          }
        }
      }
    } catch (e: any) {
      report.errors.push(`版本清理失败：${e?.message || e}`);
    }

    // 3) 回收站按策略清理
    try {
      const r = await this.purgeExpiredTrash(Number(policy.autoCleanupDays) || 30);
      report.trashPurged = r.purged;
      if (r.failed) report.errors.push(`回收站清理失败 ${r.failed} 个`);
    } catch (e: any) {
      report.errors.push(`回收站清理失败：${e?.message || e}`);
    }

    await this.settings.recordStorageRun(report);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName || '系统定时任务',
      action: 'assets.storage.apply',
      targetType: 'asset',
      detail: report,
    });
    return report;
  }

  /** 冷存储概览：分层计数、总容量、回收站数量与最近一次策略执行结果 */
  async storageStats(user?: RequestUser) {
    const all = await this.scopedRows(user);
    const tiers: Record<string, number> = { hot: 0, cold: 0, archived: 0 };
    let totalBytes = 0;
    let trash = 0;
    for (const r of all) {
      if (r.status === 'deleted') {
        trash += 1;
        continue;
      }
      const t = r.tier || 'hot';
      tiers[t] = (tiers[t] || 0) + 1;
      totalBytes += Number(r.sizeBytes || 0);
    }
    const lastRun = await this.settings.getStoragePolicyRun();
    return {
      tiers,
      totalBytes,
      trash,
      lastRunAt: lastRun?.lastRunAt || null,
      lastReport: lastRun?.report || null,
    };
  }

  /** 按租户收敛的素材行（管理员看全量，其余只看自己团队树） */
  private async scopedRows(user?: RequestUser): Promise<Asset[]> {
    const scopeTeamId = user?.role === 'admin' ? undefined : user?.teamId;
    if (!scopeTeamId) return this.repo.find();
    const ids = await this.teams.scopeIds(Number(scopeTeamId));
    return this.repo.find({ where: { teamId: In(ids) } });
  }

  /** 彻底删除：移除对象存储上的所有版本文件与数据库记录 */
  async purge(id: number, operator?: { userId?: number; userName?: string }, user?: RequestUser) {
    const asset = await this.findAccessible(id, user, '无权删除其他团队的素材');
    const versions = await this.verRepo.find({ where: { assetId: id } });
    const keys = new Set<string>([...versions.map((v) => v.storageKey), asset.storageKey]);
    for (const key of keys) {
      try {
        await this.storage.remove(key);
      } catch (err) {
        this.logger.warn(`对象删除失败 ${key}: ${(err as Error).message}`);
      }
    }
    await this.verRepo.delete({ assetId: id });
    await this.repo.delete(id);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'asset.purge',
      targetType: 'asset',
      targetId: id,
      detail: { name: asset.name, files: keys.size },
    });
    return { id };
  }

  /**
   * 批量软删（移入回收站）：逐条走软删逻辑（含租户校验），
   * 单条失败不影响其余，返回成功 / 失败明细。
   */
  async batchSoftDelete(ids: number[], operator?: { userId?: number; userName?: string }, user?: RequestUser) {
    const succeeded: number[] = [];
    const failed: { id: number; reason: string }[] = [];
    for (const id of ids) {
      try {
        await this.softDelete(id, operator, user);
        succeeded.push(id);
      } catch (e: any) {
        failed.push({ id, reason: e?.message || '删除失败' });
      }
    }
    return { succeeded, failed };
  }

  /** 批量恢复：回收站内逐条恢复（含租户校验） */
  async batchRestore(ids: number[], operator?: { userId?: number; userName?: string }, user?: RequestUser) {
    const succeeded: number[] = [];
    const failed: { id: number; reason: string }[] = [];
    for (const id of ids) {
      try {
        await this.restore(id, operator, user);
        succeeded.push(id);
      } catch (e: any) {
        failed.push({ id, reason: e?.message || '恢复失败' });
      }
    }
    return { succeeded, failed };
  }

  /** 批量彻底删除：移除对象存储文件与数据库记录（不可撤销） */
  async batchPurge(ids: number[], operator?: { userId?: number; userName?: string }, user?: RequestUser) {
    const succeeded: number[] = [];
    const failed: { id: number; reason: string }[] = [];
    for (const id of ids) {
      try {
        await this.purge(id, operator, user);
        succeeded.push(id);
      } catch (e: any) {
        failed.push({ id, reason: e?.message || '彻底删除失败' });
      }
    }
    return { succeeded, failed };
  }

  /* ==================== 平台适配预处理 ==================== */

  /**
   * 登记适配规格：写入 metadata.adaptations[platform]，并按需登记封面候选。
   * 真实转码在 Worker 中执行（后续接入 MCP 媒体工具或 ffmpeg），
   * 完成后回调 update({ platformReady: { 平台: true } })。
   */
  async adapt(
    id: number,
    dto: AdaptAssetDto,
    operator?: { userId?: number; userName?: string },
    user?: RequestUser,
  ) {
    const asset = await this.findAccessible(id, user, '无权修改其他团队的素材');

    const meta = this.parseJson<any>(asset.metadata) || {};
    meta.adaptations = { ...(meta.adaptations || {}), [dto.platform]: {
      ratio: dto.ratio || '9:16',
      bitrateKbps: dto.bitrateKbps ?? null,
      status: 'pending',
      requestedAt: new Date().toISOString(),
    } };
    if (dto.generateCover) {
      meta.coverCandidates = { status: 'pending', requestedAt: new Date().toISOString(), count: 0 };
    }
    asset.metadata = JSON.stringify(meta);
    const saved = await this.repo.save(asset);

    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'asset.adapt',
      targetType: 'asset',
      targetId: id,
      detail: { platform: dto.platform, ratio: dto.ratio, bitrateKbps: dto.bitrateKbps },
    });
    return this.toView(saved);
  }

  /* ==================== 多尺寸派生 / 转码（阶段1） ==================== */

  /**
   * 图片多尺寸派生：按 1:1 / 3:4 / 16:9 / 9:16 等比例生成多个子素材。
   * sharp 为可选依赖：未安装时降级返回 supported=false，不阻断主流程。
   */
  async derive(
    id: number,
    sizes: string[],
    operator?: { userId?: number; userName?: string },
    user?: RequestUser,
  ) {
    const asset = await this.findAccessible(id, user, '无权操作其他团队的素材');
    if (asset.type !== 'image') throw new BadRequestException('仅图片素材支持多尺寸派生');

    const sharp = this.loadSharp();
    const source = await this.storage.get(asset.storageKey);
    const meta = this.parseJson<any>(asset.metadata) || {};

    if (!sharp) {
      meta.derive = { status: 'unavailable', reason: 'sharp 未安装', at: new Date().toISOString() };
      asset.metadata = JSON.stringify(meta);
      await this.repo.save(asset);
      return {
        supported: false,
        reason:
          '服务端未安装 sharp，无法生成多尺寸；请在部署环境安装 sharp（npm i -w server sharp）或上传预裁剪图片；' +
          '实例能力可用 GET /api/health/capabilities 自查',
        items: [],
      };
    }

    const info = await sharp(source).metadata();
    asset.width = info.width ?? asset.width;
    asset.height = info.height ?? asset.height;

    const preset: Record<string, [number, number]> = {
      '1:1': [1080, 1080],
      '3:4': [1080, 1440],
      '16:9': [1920, 1080],
      '9:16': [1080, 1920],
      '4:3': [1440, 1080],
    };
    const wanted = sizes?.length ? sizes : ['1:1', '3:4', '16:9', '9:16'];
    const items: any[] = [];
    for (const ratio of wanted) {
      const target = preset[ratio];
      if (!target) continue;
      const [w, h] = target;
      const buf = await sharp(source).resize(w, h, { fit: 'cover', position: 'centre' }).jpeg({ quality: 88 }).toBuffer();
      const key = this.storage.keyOf(`${asset.name}-${ratio}.jpg`);
      await this.storage.put(buf, key, 'image/jpeg');
      const derived = await this.repo.save(
        this.repo.create({
          teamId: asset.teamId,
          name: `${asset.name} · ${ratio}`,
          type: 'image',
          storageKey: key,
          mimeType: 'image/jpeg',
          sizeBytes: buf.length,
          tags: asset.tags,
          source: 'ai',
          platformReady: JSON.stringify({}),
          status: 'active',
          width: w,
          height: h,
          metadata: JSON.stringify({ derivedFrom: asset.id, ratio }),
          createdBy: operator?.userName || asset.createdBy,
        }),
      );
      items.push({ id: derived.id, ratio, width: w, height: h, storageKey: key, url: this.storage.publicUrl(key) });
    }
    meta.derive = { status: 'done', at: new Date().toISOString(), count: items.length };
    asset.metadata = JSON.stringify(meta);
    await this.repo.save(asset);

    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'asset.derive',
      targetType: 'asset',
      targetId: id,
      detail: { sizes: wanted, count: items.length },
    });
    return {
      supported: true,
      source: { id: asset.id, width: asset.width, height: asset.height },
      items,
    };
  }

  /**
   * 视频转码：调用系统 ffmpeg 统一为 H.264/AAC、可指定分辨率与码率，并抽出首帧作封面候选。
   * ffmpeg 不可用时降级返回 supported=false（不伪造产物）。
   */
  async transcode(
    id: number,
    preset: { width?: number; height?: number; bitrateKbps?: number; format?: string },
    operator?: { userId?: number; userName?: string },
    user?: RequestUser,
  ) {
    const asset = await this.findAccessible(id, user, '无权操作其他团队的素材');
    if (asset.type !== 'video') throw new BadRequestException('仅视频素材支持转码');

    const input = await this.storage.get(asset.storageKey);
    const dir = tmpdir();
    const inPath = join(dir, `in-${randomUUID()}.mp4`);
    const outPath = join(dir, `out-${randomUUID()}.mp4`);
    const coverPath = join(dir, `cover-${randomUUID()}.jpg`);
    const execFileAsync = promisify(execFile) as any;
    try {
      await writeFile(inPath, input);
      const args = ['-y', '-i', inPath, '-c:v', 'libx264', '-preset', 'veryfast'];
      if (preset.width && preset.height) args.push('-vf', `scale=${preset.width}:${preset.height}`);
      if (preset.bitrateKbps) args.push('-b:v', `${preset.bitrateKbps}k`);
      args.push('-c:a', 'aac', '-movflags', '+faststart', outPath);
      await execFileAsync('ffmpeg', args, { timeout: 10 * 60 * 1000, maxBuffer: 32 * 1024 * 1024 });

      const out = await readFile(outPath);
      const key = this.storage.keyOf(`${asset.name}-transcoded.mp4`);
      await this.storage.put(out, key, 'video/mp4');

      // 抽首帧作封面（失败不影响转码结果）
      let cover: { key: string; url: string } | null = null;
      try {
        await execFileAsync('ffmpeg', ['-y', '-i', outPath, '-frames:v', '1', coverPath], {
          timeout: 60 * 1000,
          maxBuffer: 8 * 1024 * 1024,
        });
        const coverBuf = await readFile(coverPath);
        const coverKey = this.storage.keyOf(`${asset.name}-cover.jpg`);
        await this.storage.put(coverBuf, coverKey, 'image/jpeg');
        cover = { key: coverKey, url: this.storage.publicUrl(coverKey) };
      } catch {
        cover = null;
      }

      const derived = await this.repo.save(
        this.repo.create({
          teamId: asset.teamId,
          name: `${asset.name} · 转码`,
          type: 'video',
          storageKey: key,
          mimeType: 'video/mp4',
          sizeBytes: out.length,
          tags: asset.tags,
          source: 'ai',
          platformReady: JSON.stringify({}),
          status: 'active',
          width: preset.width ?? asset.width,
          height: preset.height ?? asset.height,
          metadata: JSON.stringify({ derivedFrom: asset.id, transcoded: preset, cover }),
          createdBy: operator?.userName || asset.createdBy,
        }),
      );

      await this.audit.record({
        userId: operator?.userId,
        userName: operator?.userName,
        action: 'asset.transcode',
        targetType: 'asset',
        targetId: id,
        detail: { derivedId: derived.id, preset },
      });
      return {
        supported: true,
        item: { id: derived.id, storageKey: key, url: this.storage.publicUrl(key) },
        cover,
      };
    } catch (e: any) {
      const missing = e?.code === 'ENOENT' || /ffmpeg/i.test(String(e?.message || ''));
      return {
        supported: false,
        reason: missing
          ? '服务端未安装 ffmpeg，无法转码；请在镜像或宿主机安装 ffmpeg；实例能力可用 GET /api/health/capabilities 自查'
          : `转码失败：${e?.message || e}`,
      };
    } finally {
      void unlink(inPath).catch(() => undefined);
      void unlink(outPath).catch(() => undefined);
      void unlink(coverPath).catch(() => undefined);
    }
  }

  /** 动态加载 sharp（可选依赖） */
  private loadSharp(): any | null {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      return require('sharp');
    } catch {
      return null;
    }
  }

  /**
   * 模板海报：以素材为底图叠加标题/副标题，输出新素材（sharp 可选依赖）。
   * 用于封面/海报批量生产；未安装 sharp 时降级提示。
   */
  async renderPoster(
    id: number,
    opts: { title?: string; subtitle?: string; width?: number; height?: number },
    operator?: { userId?: number; userName?: string },
    user?: RequestUser,
  ) {
    const asset = await this.findAccessible(id, user, '无权操作其他团队的素材');
    const sharp = this.loadSharp();
    if (!sharp) {
      return { supported: false, reason: '服务端未安装 sharp，无法渲染模板海报' };
    }
    const w = Number(opts.width) || 1080;
    const h = Number(opts.height) || 1440;
    const title = this.escapeXml(opts.title || '');
    const subtitle = this.escapeXml(opts.subtitle || '');
    const source = await this.storage.get(asset.storageKey);
    const base = await sharp(source).resize(w, h, { fit: 'cover', position: 'centre' }).toBuffer();
    const svg = `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
    <stop offset="55%" stop-color="rgba(0,0,0,0)"/>
    <stop offset="100%" stop-color="rgba(0,0,0,0.66)"/>
  </linearGradient></defs>
  <rect width="${w}" height="${h}" fill="url(#g)"/>
  <text x="60" y="${h - 220}" font-size="64" font-weight="700" fill="#ffffff" font-family="sans-serif">${title}</text>
  <text x="60" y="${h - 140}" font-size="34" fill="#e8e8e8" font-family="sans-serif">${subtitle}</text>
</svg>`;
    const out = await sharp(base)
      .composite([{ input: Buffer.from(svg), top: 0, left: 0 }])
      .jpeg({ quality: 90 })
      .toBuffer();
    const key = this.storage.keyOf(`${asset.name}-poster.jpg`);
    await this.storage.put(out, key, 'image/jpeg');
    const derived = await this.repo.save(
      this.repo.create({
        teamId: asset.teamId,
        name: `${asset.name} · 海报`,
        type: 'image',
        storageKey: key,
        mimeType: 'image/jpeg',
        sizeBytes: out.length,
        tags: asset.tags,
        source: 'ai',
        platformReady: JSON.stringify({}),
        status: 'active',
        width: w,
        height: h,
        metadata: JSON.stringify({ derivedFrom: asset.id, poster: opts }),
        createdBy: operator?.userName || asset.createdBy,
      }),
    );
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'asset.poster',
      targetType: 'asset',
      targetId: id,
      detail: { derivedId: derived.id, width: w, height: h },
    });
    return { supported: true, item: { id: derived.id, storageKey: key, url: this.storage.publicUrl(key) } };
  }

  /** SVG 文本转义，避免标题中的特殊字符破坏模板 */
  private escapeXml(s: string): string {
    const map: Record<string, string> = {
      '<': '&lt;',
      '>': '&gt;',
      '&': '&amp;',
      "'": '&apos;',
      '"': '&quot;',
    };
    return String(s).replace(/[<>&'"]/g, (c) => map[c] || c);
  }

  /**
   * 旁路更新最近访问时间（用于冷存储阈值判定），失败不影响读取。
   * 1 小时内已更新过则跳过，避免公开 raw 被高频读取时形成写放大。
   */
  async touchAccess(id: number): Promise<void> {
    try {
      const cutoff = new Date(Date.now() - 60 * 60 * 1000);
      await this.repo
        .createQueryBuilder()
        .update()
        .set({ lastAccessedAt: new Date() })
        .where('id = :id', { id })
        .andWhere('(lastAccessedAt IS NULL OR lastAccessedAt < :cutoff)', { cutoff })
        .execute();
    } catch {
      /* 旁路能力，静默降级 */
    }
  }

  /** 读取原始文件（预览 / 下载） */
  async raw(id: number, user?: RequestUser): Promise<{ buffer: Buffer; mimeType: string; name: string }> {
    const asset = await this.findAccessible(id, user);
    const buffer = await this.storage.get(asset.storageKey);
    void this.touchAccess(id);
    return { buffer, mimeType: asset.mimeType || 'application/octet-stream', name: asset.name };
  }

  /** 按存储键读取原始文件（供对外公开下载端点使用，平台 / CSP 拉取素材走此通道） */
  async rawByKey(key: string): Promise<{ buffer: Buffer; mimeType: string; name: string }> {
    const asset = await this.repo.findOne({ where: { storageKey: key } });
    // 回收站里的素材即便知道 key 也不能继续外发：软删后公开 URL 必须立即失效
    if (!asset || asset.status === 'deleted') throw new NotFoundException('素材不存在或已删除');
    const buffer = await this.storage.get(asset.storageKey);
    void this.touchAccess(asset.id);
    return { buffer, mimeType: asset.mimeType || 'application/octet-stream', name: asset.name };
  }

  /** 标签云：聚合团队素材的热门标签（Top N），统一标签体系 */
  async tagsCloud(teamId?: number, limit = 30): Promise<{ tag: string; count: number }[]> {
    const qb = this.repo.createQueryBuilder('a').where("a.tags IS NOT NULL AND a.tags != '[]'");
    if (teamId) {
      const tids = await this.teams.scopeIds(Number(teamId));
      qb.andWhere('a.teamId IN (:...tids)', { tids });
    }
    const rows = await qb.getMany();
    const freq = new Map<string, number>();
    for (const r of rows) {
      const arr = this.parseJson<string[]>(r.tags) || [];
      for (const t of arr) freq.set(t, (freq.get(t) || 0) + 1);
    }
    return [...freq.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, limit);
  }

  /**
   * 按标签 / 关键词推荐素材（自动配图）。
   *
   * 打分规则可解释：标签完全命中权重最高，名称命中次之，标签包含关键词再次之。
   * 候选池限制在最近 200 条 active 素材，避免大表全量扫描；
   * 无任何命中时按最新上传兜底，并明确标注「未命中关键词」，不假装相关。
   */
  async recommend(opts: {
    tags?: string[];
    keywords?: string[];
    mediaType?: string;
    teamId?: number;
    limit?: number;
  }): Promise<any[]> {
    const limit = Math.max(1, Math.min(opts.limit ?? 6, 20));
    const wantTags = (opts.tags || []).map((t) => String(t).trim().toLowerCase()).filter(Boolean);
    const wantKeywords = (opts.keywords || []).map((t) => String(t).trim()).filter(Boolean);

    const qb = this.repo.createQueryBuilder('a').where('a.status = :st', { st: 'active' });
    // 内容形态决定可用素材类型：图文/图片只配图片，视频只配视频，纯文本不限制
    if (opts.mediaType === 'image' || opts.mediaType === 'graphic') {
      qb.andWhere('a.type = :type', { type: 'image' });
    } else if (opts.mediaType === 'video') {
      qb.andWhere('a.type = :type', { type: 'video' });
    }
    if (opts.teamId) {
      const tids = await this.teams.scopeIds(Number(opts.teamId));
      qb.andWhere('a.teamId IN (:...tids)', { tids });
    }
    const pool = await qb.orderBy('a.id', 'DESC').take(200).getMany();

    const scored = pool
      .map((row) => {
        const rowTags = (this.parseJson<string[]>(row.tags) || []).map((t) => String(t).toLowerCase());
        const tagHits = wantTags.filter((t) => rowTags.some((rt) => rt === t || rt.includes(t) || t.includes(rt)));
        const nameHits = wantKeywords.filter((k) => String(row.name || '').includes(k));
        const keywordTagHits = wantKeywords.filter((k) =>
          rowTags.some((rt) => rt.includes(String(k).toLowerCase())),
        );
        const score = tagHits.length * 3 + nameHits.length * 2 + keywordTagHits.length;
        const reasons: string[] = [];
        if (tagHits.length) reasons.push(`标签命中：${tagHits.join('、')}`);
        if (nameHits.length) reasons.push(`名称匹配：${nameHits.join('、')}`);
        if (!reasons.length && keywordTagHits.length) reasons.push(`标签相关：${keywordTagHits.join('、')}`);
        return { row, score, reason: reasons.join('；') };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || Number(b.row.id) - Number(a.row.id))
      .slice(0, limit);

    if (scored.length) {
      return scored.map((x) => ({ ...this.toView(x.row), matchReason: x.reason, score: x.score }));
    }
    return pool.slice(0, limit).map((row) => ({
      ...this.toView(row),
      matchReason: '暂无标签命中，按最新上传排序',
      score: 0,
    }));
  }

  /**
   * 校验素材可用于内容：存在、未在回收站、且属于当前租户。
   * 内容的 assetIds / 发布任务的 assetKeys 都是弱引用（JSON），
   * 写库前不逐个确认归属，就能把别家团队的素材挂到自己内容上并发布出去。
   */
  async assertOwned(ids: number[], user?: RequestUser, message = '无权使用其他团队的素材'): Promise<void> {
    const list = Array.from(
      new Set((ids || []).map((n) => Number(n)).filter((n) => Number.isFinite(n) && n > 0)),
    );
    if (!list.length) return;
    const rows = await this.repo.find({ where: { id: In(list) } });
    const found = new Set(rows.map((r) => Number(r.id)));
    const missing = list.filter((id) => !found.has(id));
    if (missing.length) throw new BadRequestException(`素材不存在或已被清除：${missing.join('、')}`);
    for (const row of rows) {
      if (row.status !== 'active') throw new BadRequestException(`素材 #${row.id} 已在回收站，不能用于内容`);
      await assertTeam(user, row.teamId, this.teams, message);
    }
  }

  /**
   * 素材上传通道：把内部 storageKey / 素材 ID 解析成平台可拉取的绝对 URL。
   * 发布前调用，确保平台（抖音 / 小红书等）能直接拉取素材二进制；
   * 非 active 或查不到的素材会被跳过，避免把内部键泄露给平台。
   */
  async resolvePublicUrls(keys: string[]): Promise<string[]> {
    const urls: string[] = [];
    for (const k of keys || []) {
      if (!k) continue;
      let asset: Asset | null = null;
      if (/^\d+$/.test(k)) asset = await this.repo.findOne({ where: { id: Number(k) } });
      if (!asset) asset = await this.repo.findOne({ where: { storageKey: k } });
      if (!asset || asset.status !== 'active') continue;
      urls.push(this.storage.publicUrl(asset.storageKey));
    }
    return urls;
  }

  /**
   * 直读素材二进制（multipart 上传类平台用）。
   *
   * 与 resolvePublicUrls 的区别：那条链路把素材变成「平台可拉取的 URL」，
   * 需要容器能访问到自己的公网地址；二进制直传则从对象存储读取，内网/离线环境同样可用。
   */
  async readAssetBinaries(
    keys: Array<string | number>,
    opts: { maxBytes?: number } = {},
  ): Promise<{ key: string; name: string; mimeType: string; data: Buffer; type: string }[]> {
    const maxBytes = opts.maxBytes ?? MAX_SIZE;
    const out: { key: string; name: string; mimeType: string; data: Buffer; type: string }[] = [];
    for (const raw of keys || []) {
      const k = raw === undefined || raw === null ? '' : String(raw);
      if (!k) continue;
      let asset: Asset | null = null;
      if (/^\d+$/.test(String(k))) asset = await this.repo.findOne({ where: { id: Number(k) } });
      if (!asset) asset = await this.repo.findOne({ where: { storageKey: String(k) } });
      if (!asset || asset.status !== 'active') continue;
      if (Number(asset.sizeBytes || 0) > maxBytes) {
        this.logger.warn(`素材 #${asset.id} 超过直传上限（${asset.sizeBytes} > ${maxBytes}），已跳过二进制读取`);
        continue;
      }
      const data = await this.storage.get(asset.storageKey);
      out.push({
        key: asset.storageKey,
        name: asset.name || `asset-${asset.id}`,
        mimeType: asset.mimeType || this.guessMime(asset.type, asset.name),
        data,
        type: asset.type,
      });
    }
    return out;
  }

  /* ==================== 内部 ==================== */

  private guessMime(type: string, name = ''): string {
    if (type === 'video') return 'video/mp4';
    if (type === 'audio') return 'audio/mpeg';
    if (type === 'image') return /\.png$/i.test(name) ? 'image/png' : 'image/jpeg';
    return 'application/octet-stream';
  }

  private guessType(mime = '', name = ''): string {
    if (mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(name)) return 'image';
    if (mime.startsWith('video/') || /\.(mp4|mov|avi|mkv|webm|flv)$/i.test(name)) return 'video';
    if (mime.startsWith('audio/') || /\.(mp3|wav|aac|flac|m4a)$/i.test(name)) return 'audio';
    return 'doc';
  }

  private parseJson<T = any>(raw: string): T | null {
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  private toView(r: Asset) {
    return {
      id: r.id,
      teamId: r.teamId,
      name: r.name,
      type: r.type,
      storageKey: r.storageKey,
      mimeType: r.mimeType,
      sizeBytes: Number(r.sizeBytes || 0),
      tags: this.parseJson<string[]>(r.tags) || [],
      source: r.source,
      platformReady: this.parseJson<Record<string, boolean>>(r.platformReady) || {},
      sourceTaskId: r.sourceTaskId,
      modelName: r.modelName,
      status: r.status,
      metadata: this.parseJson(r.metadata) || {},
      createdBy: r.createdBy,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };
  }
}
