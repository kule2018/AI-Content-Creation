import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { mkdir, rm, writeFile } from 'fs/promises';
import { readFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { Repository } from 'typeorm';
import { MediaReview } from './entities/media-review.entity';
import { Asset } from '../assets/entities/asset.entity';
import { StorageService } from '../assets/storage/storage.service';
import { SensitiveWordService } from './sensitive-word.service';
import { PageQueryDto, toPageResult, toSkipTake } from '../common/pagination';
import {
  ACTION_RANK,
  asrConfigured,
  asrText,
  binaryAvailable,
  extractAudio,
  extractFrames,
  hasAudioStream,
  imageMeta,
  nsfwConfigured,
  nsfwSignal,
  ocrAvailable,
  ocrText,
  probeDurationSec,
  skinHeuristic,
  stricter,
  type EngineSignal,
  type MediaAction,
} from './media-engines';

/** 同一素材的审核结果复用窗口（默认 12 小时），避免每次发布都重跑抽帧 */
const CACHE_MS = 12 * 60 * 60 * 1000;

export interface MediaReviewView {
  id: number;
  assetId: number;
  teamId: number | null;
  assetType: string;
  status: string;
  action: MediaAction;
  score: number;
  labels: string[];
  transcript: string;
  frames: number;
  engines: string[];
  reasons: string[];
  detail: any;
  createdAt: Date;
  updatedAt: Date;
}

export interface MediaGuardResult {
  blocked: { assetId: number; labels: string[] }[];
  review: { assetId: number; labels: string[] }[];
  unsupported: number[];
}

/**
 * 媒体合规审核（图片 / 视频 / 音频）。
 *
 * 设计原则与文本审核保持一致：**不伪造通过**。
 *  - 引擎全部不可用 → status=unsupported，并把原因写清楚（不默认 pass）；
 *  - 任一引擎给出 block → 结论 block（发布 / 提交审核会被拦下）；
 *  - 只有 review 级证据 → 结论 review（放行但要求人工确认）。
 *
 * 引擎清单（按可用性自动组合）：
 *  1) sharp + 肤色占比启发式（离线兜底，仅到 review）；
 *  2) 外部鉴黄 / 内容安全接口（MEDIA_NSFW_URL）；
 *  3) ffmpeg 抽帧（视频画面逐帧走 1、2）；
 *  4) tesseract OCR（画面文字 → 敏感词库）；
 *  5) ASR 转写（音轨 → 敏感词库，ASR_API_URL）。
 */
@Injectable()
export class MediaModerationService {
  private readonly logger = new Logger(MediaModerationService.name);

  constructor(
    @InjectRepository(MediaReview) private readonly repo: Repository<MediaReview>,
    @InjectRepository(Asset) private readonly assets: Repository<Asset>,
    private readonly storage: StorageService,
    private readonly words: SensitiveWordService,
    private readonly config: ConfigService,
  ) {}

  /* ==================== 能力探针 ==================== */

  async capabilities() {
    const [ffmpeg, tesseract] = await Promise.all([
      binaryAvailable('ffmpeg', ['-version']),
      ocrAvailable(),
    ]);
    return {
      sharp: this.sharpAvailable(),
      ffmpeg,
      ocr: tesseract,
      nsfwApi: nsfwConfigured(),
      asrApi: asrConfigured(),
      /** 有任一引擎能给出画面判定 */
      imageReview: this.sharpAvailable() || nsfwConfigured(),
      videoReview: ffmpeg && (this.sharpAvailable() || nsfwConfigured()),
      audioReview: asrConfigured(),
      hints: [
        !nsfwConfigured() ? '未配置 MEDIA_NSFW_URL：图片/视频鉴黄只有肤色启发式，建议接入真实鉴黄服务' : '',
        !tesseract ? '未安装 tesseract：视频/图片画面文字（OCR）无法审核' : '',
        !asrConfigured() ? '未配置 ASR_API_URL：视频/音频语音内容无法转写审核' : '',
      ].filter(Boolean),
    };
  }

  /* ==================== 审核入口 ==================== */

  async review(
    assetId: number,
    opts: { frames?: number; force?: boolean; createdBy?: string } = {},
  ): Promise<MediaReviewView> {
    const asset = await this.assets.findOne({ where: { id: assetId } });
    if (!asset) throw new NotFoundException('素材不存在');

    if (!opts.force) {
      const cached = await this.repo.findOne({ where: { assetId }, order: { id: 'DESC' } });
      if (cached && cached.status !== 'pending' && Date.now() - new Date(cached.createdAt).getTime() < CACHE_MS) {
        return this.toView(cached);
      }
    }

    const pending = await this.repo.save(
      this.repo.create({
        teamId: asset.teamId ?? null,
        assetId,
        assetType: asset.type,
        status: 'pending',
        action: 'pass',
        score: 0,
        frames: 0,
        createdBy: opts.createdBy,
      }),
    );

    try {
      const result = await this.analyze(asset, opts.frames);
      pending.status = result.status;
      pending.action = result.action;
      pending.score = result.score;
      pending.labels = JSON.stringify(result.labels);
      pending.transcript = result.transcript || null;
      pending.frames = result.frames;
      pending.engine = result.engines.join(',');
      pending.reasons = result.reasons.length ? result.reasons.join('\n') : null;
      pending.detail = JSON.stringify(result.detail);
      const saved = await this.repo.save(pending);
      this.logger.log(
        `媒体审核：素材 #${assetId}（${asset.type}）→ ${saved.status}（${saved.score} 分，引擎 ${saved.engine || '无'}）`,
      );
      return this.toView(saved);
    } catch (e: any) {
      pending.status = 'failed';
      pending.reasons = String(e?.message || e);
      const saved = await this.repo.save(pending);
      this.logger.warn(`媒体审核失败：素材 #${assetId}：${e?.message || e}`);
      return this.toView(saved);
    }
  }

  /** 最近一次审核结果（无记录返回 null） */
  async latest(assetId: number): Promise<MediaReviewView | null> {
    const row = await this.repo.findOne({ where: { assetId }, order: { id: 'DESC' } });
    return row ? this.toView(row) : null;
  }

  async list(query: PageQueryDto & { assetId?: number; status?: string; teamId?: number }) {
    const qb = this.repo.createQueryBuilder('m');
    if (query.assetId) qb.andWhere('m.assetId = :aid', { aid: Number(query.assetId) });
    if (query.status) qb.andWhere('m.status = :st', { st: query.status });
    if (query.teamId) qb.andWhere('m.teamId = :tid', { tid: Number(query.teamId) });
    if (query.keyword) qb.andWhere('m.labels LIKE :kw', { kw: `%${query.keyword}%` });
    const { skip, take } = toSkipTake(query);
    const [rows, total] = await qb.orderBy('m.id', 'DESC').skip(skip).take(take).getManyAndCount();
    return toPageResult(rows.map((r) => this.toView(r)), total, query);
  }

  /** 审核结论汇总（按状态分布 + 引擎可用性） */
  async stats(teamId?: number) {
    const qb = this.repo.createQueryBuilder('m');
    if (teamId) qb.andWhere('m.teamId = :tid', { tid: Number(teamId) });
    const rows = await qb.select('m.status', 'st').addSelect('COUNT(*)', 'c').groupBy('m.status').getRawMany();
    const byStatus: Record<string, number> = {};
    let total = 0;
    for (const r of rows) {
      byStatus[r.st] = Number(r.c);
      total += Number(r.c);
    }
    return { total, byStatus, capabilities: await this.capabilities() };
  }

  /**
   * 发布 / 提交审核前的媒体卡口。
   * 返回 block 列表（必须拦下）与 review 列表（提示人工确认）；没有记录时先跑一次审核。
   */
  async guardAssets(assetIds: number[], opts: { autoReview?: boolean } = {}): Promise<MediaGuardResult> {
    const out: MediaGuardResult = { blocked: [], review: [], unsupported: [] };
    const autoReview = opts.autoReview !== false;
    for (const raw of assetIds || []) {
      const id = Number(raw);
      if (!Number.isFinite(id)) continue;
      let row = await this.repo.findOne({ where: { assetId: id }, order: { id: 'DESC' } });
      const stale = !row || Date.now() - new Date(row.createdAt).getTime() >= CACHE_MS;
      if (autoReview && stale) {
        try {
          // 卡口内联审核不能无限等：超时按「未完成审核」处理（不拦发布，但记录告警）
          const budget = Number(this.config.get<string>('MEDIA_GUARD_TIMEOUT_MS') || 90_000);
          const view = await this.withTimeout(this.review(id, { force: true }), budget);
          row = await this.repo.findOne({ where: { id: view.id } });
        } catch (e: any) {
          this.logger.warn(`媒体审核跳过：素材 #${id}：${e?.message || e}`);
        }
      }
      if (!row) {
        out.unsupported.push(id);
        continue;
      }
      const labels = this.parseJson<string[]>(row.labels) || [];
      if (row.status === 'block') out.blocked.push({ assetId: id, labels });
      else if (row.status === 'review') out.review.push({ assetId: id, labels });
      else if (row.status === 'unsupported' || row.status === 'failed') out.unsupported.push(id);
    }
    return out;
  }

  /* ==================== 分析实现 ==================== */

  private async analyze(asset: Asset, frameCount?: number) {
    const engines: string[] = [];
    const reasons: string[] = [];
    const detail: any = { signals: [] as any[], ocr: '', asr: '', type: asset.type };
    let action: MediaAction = 'pass';
    let score = 0;
    let frames = 0;
    let transcript = '';

    const collect = (sig: EngineSignal): void => {
      detail.signals.push(sig);
      if (!engines.includes(sig.engine)) engines.push(sig.engine);
      if (!sig.supported) {
        if (sig.note) reasons.push(`${sig.engine}：${sig.note}`);
        return;
      }
      action = stricter(action, sig.action);
      score = Math.max(score, sig.score);
    };

    if (asset.type === 'image') {
      const buf = await this.storage.get(asset.storageKey);
      const meta = await imageMeta(buf);
      if (meta.ok) {
        detail.width = meta.width;
        detail.height = meta.height;
      } else if (meta.note) {
        reasons.push(`sharp：${meta.note}`);
      }
      collect(await skinHeuristic(buf));
      collect(await nsfwSignal(buf, asset.mimeType || 'image/jpeg'));

      // 图片 OCR：识别画面文字后走敏感词库
      const tmp = await this.makeWorkDir();
      try {
        const file = join(tmp, 'image.jpg');
        await writeFile(file, buf);
        const ocr = await ocrText(file);
        if (ocr.supported) {
          detail.ocr = (ocr.text || '').slice(0, 4000);
          transcript = detail.ocr;
          if (transcript.trim()) {
            const textSig = await this.scanText(transcript, 'ocr');
            collect(textSig);
          }
        } else if (ocr.note) {
          reasons.push(ocr.note);
        }
      } finally {
        await rm(tmp, { recursive: true, force: true }).catch(() => undefined);
      }
    } else if (asset.type === 'video') {
      const buf = await this.storage.get(asset.storageKey);
      const tmp = await this.makeWorkDir();
      try {
        const input = join(tmp, 'input.mp4');
        await writeFile(input, buf);
        const duration = (await probeDurationSec(input)) ?? 30;
        const n = frameCount ?? Number(this.config.get<string>('MEDIA_REVIEW_FRAMES') || 6);
        try {
          const { files, times } = await extractFrames(input, join(tmp, 'frame'), n, duration);
          frames = files.length;
          for (let i = 0; i < files.length; i += 1) {
            const frameBuf = await readFile(files[i]);
            const skin = await skinHeuristic(frameBuf);
            skin.note = `${skin.note || ''}（t=${times[i]}s）`.trim();
            collect(skin);
            if (nsfwConfigured()) {
              const nsfw = await nsfwSignal(frameBuf, 'image/jpeg');
              nsfw.note = `${nsfw.note || ''}（t=${times[i]}s）`.trim();
              collect(nsfw);
            }
            const ocr = await ocrText(files[i]);
            if (ocr.supported && ocr.text?.trim()) {
              detail.ocr = `${detail.ocr || ''}\n[t=${times[i]}s] ${ocr.text}`.slice(0, 8000);
            } else if (!ocr.supported && ocr.note) {
              reasons.push(ocr.note);
            }
          }
          detail.frames = { count: frames, times, duration };
          if (frames === 0) reasons.push('ffmpeg 未能抽出任何帧，画面未审核');
        } catch (e: any) {
          reasons.push(`ffmpeg 抽帧失败：${String(e?.message || e).slice(0, 200)}`);
        }

        // 音轨 → ASR → 敏感词（无音轨直接跳过，不当成失败）
        const hasAudio = await hasAudioStream(input);
        if (!hasAudio) {
          reasons.push('视频无音轨，跳过语音审核（ASR）');
        } else {
          try {
            const audio = join(tmp, 'audio.mp3');
            await extractAudio(input, audio);
            const asr = await asrText(audio);
            if (asr.supported) {
              detail.asr = (asr.text || '').slice(0, 8000);
              transcript = [detail.ocr, detail.asr].filter(Boolean).join('\n').slice(0, 8000);
              if (detail.asr?.trim()) collect(await this.scanText(detail.asr, 'asr'));
            } else if (asr.note) {
              reasons.push(asr.note);
            }
          } catch (e: any) {
            reasons.push(`ffmpeg 抽音轨失败：${String(e?.message || e).slice(0, 200)}`);
          }
        }

        // 画面 OCR 文本单独过一遍词库（ASR 已在上面过过）
        if (detail.ocr?.trim()) {
          const ocrSig = await this.scanText(detail.ocr, 'ocr');
          collect(ocrSig);
        }
      } finally {
        await rm(tmp, { recursive: true, force: true }).catch(() => undefined);
      }
    } else if (asset.type === 'audio') {
      const buf = await this.storage.get(asset.storageKey);
      const tmp = await this.makeWorkDir();
      try {
        const input = join(tmp, 'input.mp3');
        await writeFile(input, buf);
        const asr = await asrText(input);
        if (asr.supported) {
          detail.asr = (asr.text || '').slice(0, 8000);
          transcript = detail.asr || '';
          if (transcript.trim()) collect(await this.scanText(transcript, 'asr'));
        } else if (asr.note) {
          reasons.push(asr.note);
        }
      } finally {
        await rm(tmp, { recursive: true, force: true }).catch(() => undefined);
      }
    } else {
      reasons.push(`素材类型 ${asset.type} 不在媒体审核范围内（仅图片 / 视频 / 音频）`);
    }

    const supported = detail.signals.some((s: EngineSignal) => s.supported) || !!transcript.trim();
    const status = !supported ? 'unsupported' : action;
    const labels = Array.from(
      new Set(
        (detail.signals as EngineSignal[])
          .filter((s) => s.supported)
          .flatMap((s) => (s.action === 'pass' ? [] : s.labels)),
      ),
    ) as string[];

    // 落一份审核结论到素材 metadata，素材列表可直接展示
    try {
      const meta = this.parseJson<any>(asset.metadata) || {};
      meta.moderation = {
        status,
        action: supported ? action : 'review',
        score,
        labels,
        engines,
        at: new Date().toISOString(),
      };
      asset.metadata = JSON.stringify(meta);
      await this.assets.save(asset);
    } catch {
      /* 写素材元数据失败不影响审核结论 */
    }

    return {
      status,
      action: supported ? action : ('review' as MediaAction),
      score,
      labels,
      transcript,
      frames,
      engines,
      // 理由会落库并展示给运营：压成单行，避免把 ffmpeg 的多行 stderr 原样塞进表格
      reasons: Array.from(
        new Set(
          reasons
            .map((s) => String(s).replace(/\s+/g, ' ').trim().slice(0, 300))
            .filter(Boolean),
        ),
      ),
      detail,
    };
  }

  /** 文本（OCR / ASR 结果）走敏感词库，映射成媒体侧的统一动作 */
  private async scanText(text: string, source: string): Promise<EngineSignal> {
    const result = await this.words.scan(text);
    const words = result.hits.map((h) => h.word);
    const action: MediaAction =
      result.action === 'block' ? 'block' : result.action === 'review' || result.action === 'mask' ? 'review' : 'pass';
    return {
      engine: source === 'asr' ? 'asr-api' : 'tesseract',
      supported: true,
      action,
      score: Math.min(100, result.score),
      labels: words.length ? words.map((w) => `${source}:${w}`) : [],
      note: words.length ? `${source} 命中敏感词：${words.slice(0, 10).join('、')}` : `${source} 未命中敏感词`,
    };
  }

  /** 给内联审核加硬超时（视频抽帧 + 鉴黄可能较慢） */
  private async withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
    if (!Number.isFinite(ms) || ms <= 0) return p;
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        p,
        new Promise<T>((_, reject) => {
          timer = setTimeout(() => reject(new Error(`媒体审核超时（>${ms}ms），已跳过本次卡口`)), ms);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private async makeWorkDir(): Promise<string> {
    const dir = join(tmpdir(), `media-review-${randomUUID()}`);
    await mkdir(dir, { recursive: true });
    return dir;
  }

  private sharpAvailable(): boolean {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      require('sharp');
      return true;
    } catch {
      return false;
    }
  }

  private parseJson<T = any>(raw?: string | null): T | null {
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  private toView(r: MediaReview): MediaReviewView {
    return {
      id: r.id,
      assetId: r.assetId,
      teamId: r.teamId ?? null,
      assetType: r.assetType,
      status: r.status,
      action: (r.action as MediaAction) || 'pass',
      score: Number(r.score || 0),
      labels: this.parseJson<string[]>(r.labels) || [],
      transcript: r.transcript || '',
      frames: Number(r.frames || 0),
      engines: (r.engine || '').split(',').filter(Boolean),
      reasons: (r.reasons || '').split('\n').filter(Boolean),
      detail: this.parseJson(r.detail) || {},
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };
  }
}

/** 供外部比较动作严格度（导出便于测试与业务层判断） */
export function isBlocked(action: MediaAction): boolean {
  return ACTION_RANK[action] >= ACTION_RANK.block;
}
