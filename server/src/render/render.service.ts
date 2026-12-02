import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { execFile } from 'child_process';
import { randomUUID } from 'crypto';
import { mkdir, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { promisify } from 'util';
import { AssetsService } from '../assets/assets.service';

const execFileAsync = promisify(execFile) as any;

export interface RenderResult {
  supported: boolean;
  buffer?: Buffer;
  mimeType?: string;
  durationSec?: number;
  /** 渲染计划（片段数、转场、分辨率），便于排障与前端展示 */
  plan?: Record<string, any>;
  reason?: string;
}

export interface MixCutOptions {
  /** 参与混剪的素材 ID（按顺序拼接） */
  clipAssetIds: number[];
  /** 每段截取时长（秒）；不传则用整段，超过 maxSegmentSec 会被截断 */
  segmentSec?: number;
  maxSegmentSec?: number;
  width?: number;
  height?: number;
  /** none：硬切；fade：交叉淡化（xfade + acrossfade） */
  transition?: 'none' | 'fade';
  /** 背景音乐素材 ID（与人声混音，音量 30%） */
  bgmAssetId?: number;
  /** 单条成片最长时长（秒），超长自动截断 */
  maxDurationSec?: number;
}

export interface AvatarOptions {
  /** 数字人形象图（静态图，可做轻微推镜） */
  imageAssetId: number;
  /** 配音素材；不传时按 text 走 TTS 合成 */
  audioAssetId?: number;
  text?: string;
  width?: number;
  height?: number;
  /** 推镜效果（Ken Burns），默认开启 */
  zoom?: boolean;
}

/**
 * 真实渲染引擎（ffmpeg）。
 *
 * 覆盖两类此前只有「任务类型占位」的生成：
 *  - mixcut  批量混剪：多片段归一化（分辨率 / 帧率 / 音轨）→ 硬切或交叉淡化 → 可选 BGM 混音；
 *  - avatar  数字人：静态形象 + 配音（TTS 或已有音频）→ 带推镜的成片。
 *
 * 设计约束（与全项目一致）：**不伪造产物**。
 * ffmpeg 缺失、素材为空、TTS 未配置时返回 supported:false 并说明原因，由任务侧标记失败。
 */
@Injectable()
export class RenderService {
  private readonly logger = new Logger(RenderService.name);

  constructor(private readonly assets: AssetsService) {}

  /* ==================== 能力探针 ==================== */

  async capabilities() {
    const ffmpeg = await this.binaryAvailable('ffmpeg', ['-version']);
    return {
      ffmpeg,
      mixcut: ffmpeg,
      avatar: ffmpeg,
      tts: !!(process.env.TTS_API_URL || '').trim(),
      hints: [
        !ffmpeg ? '未安装 ffmpeg：数字人 / 批量混剪不可用（生产镜像已内置 ffmpeg）' : '',
        !process.env.TTS_API_URL ? '未配置 TTS_API_URL：数字人需要提供配音素材，或接入 TTS 服务' : '',
      ].filter(Boolean),
    };
  }

  /* ==================== 批量混剪 ==================== */

  async mixCut(opts: MixCutOptions): Promise<RenderResult> {
    const ids = (opts.clipAssetIds || []).map(Number).filter((n) => Number.isFinite(n));
    if (!ids.length) throw new BadRequestException('请至少提供一个视频素材');
    if (!(await this.binaryAvailable('ffmpeg', ['-version']))) {
      return { supported: false, reason: '服务端未安装 ffmpeg，无法混剪；生产镜像已内置，本地可安装 ffmpeg 后重试' };
    }

    const width = this.even(opts.width ?? 1080);
    const height = this.even(opts.height ?? 1920);
    const transition = opts.transition === 'fade' ? 'fade' : 'none';
    const fadeSec = 0.6;
    const maxSegment = Math.max(1, Number(opts.maxSegmentSec ?? 15));
    const dir = await this.makeDir();

    try {
      const files = await this.assets.readAssetBinaries(ids);
      if (!files.length) return { supported: false, reason: '混剪素材不存在或已删除（仅 active 素材可用）' };

      const segments: string[] = [];
      const durations: number[] = [];
      for (let i = 0; i < files.length; i += 1) {
        const input = join(dir, `clip-${i}${this.extOf(files[i].mimeType)}`);
        await writeFile(input, files[i].data);
        const probed = (await this.probeDuration(input)) ?? 5;
        const take = Math.min(probed, Number(opts.segmentSec) > 0 ? Number(opts.segmentSec) : probed, maxSegment);
        const out = join(dir, `seg-${i}.mp4`);
        await this.normalizeSegment(input, out, width, height, take, await this.hasAudio(input));
        segments.push(out);
        durations.push(take);
      }

      let merged = join(dir, 'merged.mp4');
      if (segments.length === 1) {
        merged = segments[0];
      } else if (transition === 'fade') {
        await this.crossFade(segments, durations, merged, fadeSec);
      } else {
        await this.concatCopy(segments, merged, dir);
      }

      if (opts.bgmAssetId) {
        const bgm = await this.assets.readAssetBinaries([Number(opts.bgmAssetId)]);
        if (bgm.length) {
          const bgmPath = join(dir, `bgm${this.extOf(bgm[0].mimeType)}`);
          await writeFile(bgmPath, bgm[0].data);
          const mixed = join(dir, 'mixed.mp4');
          await this.mixBgm(merged, bgmPath, mixed);
          merged = mixed;
        } else {
          this.logger.warn(`混剪 BGM 素材 #${opts.bgmAssetId} 不可用，已跳过混音`);
        }
      }

      const cap = Number(opts.maxDurationSec) > 0 ? Number(opts.maxDurationSec) : undefined;
      const buffer = await this.readMaybeTrim(merged, cap, join(dir, 'final.mp4'));
      const durationSec = (await this.probeDuration(merged)) ?? durations.reduce((a, b) => a + b, 0);
      this.logger.log(`混剪完成：${segments.length} 段，${durationSec.toFixed(1)}s，${width}x${height}，转场 ${transition}`);
      return {
        supported: true,
        buffer,
        mimeType: 'video/mp4',
        durationSec: cap ? Math.min(durationSec, cap) : durationSec,
        plan: { segments: segments.length, durations, width, height, transition, bgm: !!opts.bgmAssetId },
      };
    } catch (e: any) {
      return { supported: false, reason: `混剪失败：${String(e?.message || e).slice(0, 300)}` };
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  /* ==================== 数字人 ==================== */

  async avatar(opts: AvatarOptions): Promise<RenderResult> {
    if (!opts?.imageAssetId) throw new BadRequestException('数字人需要提供形象图片素材');
    if (!(await this.binaryAvailable('ffmpeg', ['-version']))) {
      return { supported: false, reason: '服务端未安装 ffmpeg，无法合成数字人视频' };
    }
    const width = this.even(opts.width ?? 1080);
    const height = this.even(opts.height ?? 1920);
    const dir = await this.makeDir();

    try {
      const imgs = await this.assets.readAssetBinaries([Number(opts.imageAssetId)]);
      if (!imgs.length) return { supported: false, reason: '形象图片素材不存在或已删除' };
      const imgPath = join(dir, `avatar${this.extOf(imgs[0].mimeType)}`);
      await writeFile(imgPath, imgs[0].data);

      let audioPath: string | null = null;
      if (opts.audioAssetId) {
        const audios = await this.assets.readAssetBinaries([Number(opts.audioAssetId)]);
        if (!audios.length) return { supported: false, reason: '配音素材不存在或已删除' };
        audioPath = join(dir, `voice${this.extOf(audios[0].mimeType)}`);
        await writeFile(audioPath, audios[0].data);
      } else if (opts.text?.trim()) {
        const tts = await this.synthesize(opts.text.trim());
        if (!tts.supported) return { supported: false, reason: tts.reason || 'TTS 不可用' };
        audioPath = join(dir, 'tts.mp3');
        await writeFile(audioPath, tts.buffer as Buffer);
      } else {
        return { supported: false, reason: '数字人需要配音素材（audioAssetId）或文案（text）+ TTS 服务' };
      }

      const out = join(dir, 'avatar.mp4');
      const vf = opts.zoom === false
        ? `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p`
        : `scale=${width * 2}:${height * 2}:force_original_aspect_ratio=increase,crop=${width * 2}:${height * 2},` +
          `zoompan=z='min(zoom+0.0004,1.10)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${width}x${height}:fps=30,` +
          `setsar=1,format=yuv420p`;
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-loop', '1',
          '-i', imgPath,
          '-i', audioPath as string,
          '-vf', vf,
          '-c:v', 'libx264',
          '-preset', 'veryfast',
          '-tune', 'stillimage',
          '-c:a', 'aac',
          '-b:a', '128k',
          '-ac', '2',
          '-ar', '44100',
          '-shortest',
          '-movflags', '+faststart',
          out,
        ],
        { timeout: 30 * 60 * 1000, maxBuffer: 32 * 1024 * 1024 },
      );

      const buffer = await readFile(out);
      const durationSec = (await this.probeDuration(out)) ?? undefined;
      this.logger.log(`数字人合成完成：${width}x${height}，${durationSec?.toFixed(1) ?? '?'}s`);
      return {
        supported: true,
        buffer,
        mimeType: 'video/mp4',
        durationSec,
        plan: { width, height, zoom: opts.zoom !== false, voice: opts.audioAssetId ? 'asset' : 'tts' },
      };
    } catch (e: any) {
      return { supported: false, reason: `数字人合成失败：${String(e?.message || e).slice(0, 300)}` };
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  /** 文本转语音（OpenAI 兼容 /v1/audio/speech）；未配置 TTS_API_URL 时明确不可用 */
  async synthesize(text: string): Promise<{ supported: boolean; buffer?: Buffer; reason?: string }> {
    const url = (process.env.TTS_API_URL || '').trim();
    if (!url) return { supported: false, reason: '未配置 TTS_API_URL，无法把文案合成为配音' };
    const fetchImpl: any = (globalThis as any).fetch;
    if (typeof fetchImpl !== 'function') return { supported: false, reason: '当前 Node 不支持 fetch' };
    try {
      const res = await fetchImpl(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(process.env.TTS_API_KEY ? { authorization: `Bearer ${process.env.TTS_API_KEY}` } : {}),
        },
        body: JSON.stringify({
          model: process.env.TTS_MODEL || 'tts-1',
          voice: process.env.TTS_VOICE || 'alloy',
          input: text.slice(0, 4000),
          response_format: 'mp3',
        }),
      });
      if (!res.ok) return { supported: true, reason: `TTS HTTP ${res.status}：${String(await res.text()).slice(0, 200)}` };
      const buf = Buffer.from(await res.arrayBuffer());
      if (!buf.length) return { supported: true, reason: 'TTS 返回空音频' };
      return { supported: true, buffer: buf };
    } catch (e: any) {
      return { supported: true, reason: `TTS 调用失败：${String(e?.message || e).slice(0, 200)}` };
    }
  }

  /* ==================== ffmpeg 内部步骤 ==================== */

  /** 片段归一化：统一分辨率 / 帧率 / 像素格式 / 音轨（无音轨补静音），保证后面能无损拼接 */
  private async normalizeSegment(
    input: string,
    output: string,
    width: number,
    height: number,
    durationSec: number,
    hasAudio: boolean,
  ): Promise<void> {
    const vf =
      `scale=${width}:${height}:force_original_aspect_ratio=decrease,` +
      `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p`;
    const args = ['-y', '-i', input];
    if (!hasAudio) args.push('-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo');
    args.push('-t', durationSec.toFixed(3), '-vf', vf, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23');
    args.push('-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2');
    if (!hasAudio) args.push('-shortest');
    args.push('-movflags', '+faststart', output);
    await execFileAsync('ffmpeg', args, { timeout: 20 * 60 * 1000, maxBuffer: 32 * 1024 * 1024 });
  }

  /** 硬切拼接：同参数片段可用 concat demuxer 无损拼接 */
  private async concatCopy(segments: string[], output: string, dir: string): Promise<void> {
    const listPath = join(dir, 'list.txt');
    const content = segments.map((s) => `file '${s.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n');
    await writeFile(listPath, `${content}\n`, 'utf8');
    await execFileAsync(
      'ffmpeg',
      ['-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', '-movflags', '+faststart', output],
      { timeout: 20 * 60 * 1000, maxBuffer: 32 * 1024 * 1024 },
    );
  }

  /** 交叉淡化：xfade 视频 + acrossfade 音频，按累计偏移串联 */
  private async crossFade(segments: string[], durations: number[], output: string, fadeSec: number): Promise<void> {
    const args: string[] = ['-y'];
    for (const s of segments) args.push('-i', s);

    const n = segments.length;
    const parts: string[] = [];
    let vLabel = '0:v';
    let aLabel = '0:a';
    let offset = 0;
    for (let i = 1; i < n; i += 1) {
      offset += Math.max(0.1, durations[i - 1] - fadeSec);
      const vNext = `v${i}`;
      const aNext = `a${i}`;
      parts.push(`[${vLabel}][${i}:v]xfade=transition=fade:duration=${fadeSec}:offset=${offset.toFixed(3)}[${vNext}]`);
      parts.push(`[${aLabel}][${i}:a]acrossfade=d=${fadeSec}:c1=tri:c2=tri[${aNext}]`);
      vLabel = vNext;
      aLabel = aNext;
    }
    args.push(
      '-filter_complex', parts.join(';'),
      '-map', `[${vLabel}]`,
      '-map', `[${aLabel}]`,
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '128k',
      '-movflags', '+faststart',
      output,
    );
    await execFileAsync('ffmpeg', args, { timeout: 30 * 60 * 1000, maxBuffer: 32 * 1024 * 1024 });
  }

  /** BGM 混音：成片音轨 + 背景音乐（30% 音量），视频流直接复制 */
  private async mixBgm(video: string, bgm: string, output: string): Promise<void> {
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-i', video,
        '-stream_loop', '-1',
        '-i', bgm,
        '-filter_complex', '[1:a]volume=0.3[bg];[0:a][bg]amix=inputs=2:duration=first:dropout_transition=0[a]',
        '-map', '0:v',
        '-map', '[a]',
        '-c:v', 'copy',
        '-c:a', 'aac', '-b:a', '128k',
        '-shortest',
        '-movflags', '+faststart',
        output,
      ],
      { timeout: 20 * 60 * 1000, maxBuffer: 32 * 1024 * 1024 },
    );
  }

  private async readMaybeTrim(file: string, capSec: number | undefined, out: string): Promise<Buffer> {
    if (!capSec) return readFile(file);
    await execFileAsync(
      'ffmpeg',
      ['-y', '-i', file, '-t', capSec.toFixed(3), '-c', 'copy', '-movflags', '+faststart', out],
      { timeout: 10 * 60 * 1000, maxBuffer: 32 * 1024 * 1024 },
    );
    return readFile(out);
  }

  private async probeDuration(file: string): Promise<number | undefined> {
    try {
      const { stdout } = await execFileAsync(
        'ffprobe',
        ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file],
        { timeout: 20_000 },
      );
      const v = Number(String(stdout).trim());
      return Number.isFinite(v) && v > 0 ? v : undefined;
    } catch {
      return undefined;
    }
  }

  private async hasAudio(file: string): Promise<boolean> {
    try {
      const { stdout } = await execFileAsync(
        'ffprobe',
        ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', file],
        { timeout: 20_000 },
      );
      return String(stdout).trim().length > 0;
    } catch {
      // ffprobe 缺失时按「有音轨」处理，ffmpeg 会自行报错并落到失败分支
      return true;
    }
  }

  private async binaryAvailable(bin: string, args: string[]): Promise<boolean> {
    try {
      await execFileAsync(bin, args, { timeout: 5000 });
      return true;
    } catch (e: any) {
      return e?.code !== 'ENOENT';
    }
  }

  private async makeDir(): Promise<string> {
    const dir = join(tmpdir(), `render-${randomUUID()}`);
    await mkdir(dir, { recursive: true });
    return dir;
  }

  private extOf(mimeType: string): string {
    const m = String(mimeType || '').toLowerCase();
    if (m.includes('png')) return '.png';
    if (m.includes('webp')) return '.webp';
    if (m.includes('mp4')) return '.mp4';
    if (m.includes('quicktime') || m.includes('mov')) return '.mov';
    if (m.includes('webm')) return '.webm';
    if (m.includes('wav')) return '.wav';
    if (m.includes('mpeg')) return '.mp3';
    if (m.includes('image')) return '.jpg';
    return '.bin';
  }

  /** libx264 要求宽高为偶数 */
  private even(v: number): number {
    const n = Math.max(2, Math.floor(Number(v) || 0));
    return n % 2 === 0 ? n : n - 1;
  }
}
