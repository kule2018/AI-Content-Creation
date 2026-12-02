import { execFile } from 'child_process';
import { readFile } from 'fs/promises';
import { promisify } from 'util';

const execFileAsync = promisify(execFile) as any;

/** 单个引擎的判定结果 */
export interface EngineSignal {
  /** sharp / heuristic / nsfw-api / tesseract / asr-api */
  engine: string;
  /** false 表示该引擎在当前实例不可用（未安装二进制 / 未配置接口），不是「判定通过」 */
  supported: boolean;
  action: 'pass' | 'review' | 'block';
  score: number;
  labels: string[];
  note?: string;
}

export type MediaAction = 'pass' | 'review' | 'block';

export const ACTION_RANK: Record<MediaAction, number> = { pass: 1, review: 2, block: 3 };

/** 取更严格的一档 */
export function stricter(a: MediaAction, b: MediaAction): MediaAction {
  return ACTION_RANK[b] > ACTION_RANK[a] ? b : a;
}

function env(key: string, fallback = ''): string {
  return String(process.env[key] || fallback).trim();
}

/** 二进制是否可执行（ENOENT 视为未安装，其它错误视为可用但执行异常） */
export async function binaryAvailable(bin: string, probeArgs: string[]): Promise<boolean> {
  try {
    await execFileAsync(bin, probeArgs, { timeout: 5000 });
    return true;
  } catch (e: any) {
    return e?.code !== 'ENOENT';
  }
}

/* ==================== ffmpeg 基础能力 ==================== */

/** 视频时长（秒）；ffprobe 缺失时返回 undefined，由调用方按默认值估算 */
export async function probeDurationSec(filePath: string): Promise<number | undefined> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', filePath],
      { timeout: 20_000 },
    );
    const v = Number(String(stdout).trim());
    return Number.isFinite(v) && v > 0 ? v : undefined;
  } catch {
    return undefined;
  }
}

/**
 * 均匀抽帧：按 fps=1/interval 抽 count 帧，最长边缩到 640（鉴黄 / OCR 足够，省 CPU）。
 * 返回抽出的帧文件路径与对应时间点。
 */
export async function extractFrames(
  filePath: string,
  outPrefix: string,
  count: number,
  durationSec: number,
): Promise<{ files: string[]; times: number[] }> {
  const n = Math.max(1, Math.min(12, Math.floor(count)));
  const interval = Math.max(1, durationSec / (n + 1));
  const pattern = `${outPrefix}-%02d.jpg`;
  await execFileAsync(
    'ffmpeg',
    [
      '-y',
      '-i', filePath,
      '-vf', `fps=1/${interval.toFixed(3)},scale=640:-2`,
      '-frames:v', String(n),
      '-q:v', '3',
      pattern,
    ],
    { timeout: 120_000, maxBuffer: 16 * 1024 * 1024 },
  );
  const files: string[] = [];
  const times: number[] = [];
  for (let i = 1; i <= n; i += 1) {
    const f = `${outPrefix}-${String(i).padStart(2, '0')}.jpg`;
    try {
      await readFile(f);
      files.push(f);
      times.push(Number((interval * i).toFixed(2)));
    } catch {
      break;
    }
  }
  return { files, times };
}

/** 是否有音轨（无音轨的视频跳过 ASR，避免 ffmpeg 报错被当成审核失败） */
export async function hasAudioStream(filePath: string): Promise<boolean> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', filePath],
      { timeout: 20_000 },
    );
    return String(stdout).trim().length > 0;
  } catch {
    // ffprobe 不可用时按「有音轨」处理，由 ffmpeg 报错兜底
    return true;
  }
}

/** 抽取音轨（16k 单声道 mp3）供 ASR 使用 */
export async function extractAudio(filePath: string, outPath: string): Promise<void> {
  await execFileAsync(
    'ffmpeg',
    ['-y', '-i', filePath, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '64k', outPath],
    { timeout: 300_000, maxBuffer: 16 * 1024 * 1024 },
  );
}

/* ==================== 本地像素启发式（无需外部依赖） ==================== */

/**
 * 肤色占比启发式：缩到 64×64 后统计肤色像素比例。
 *
 * 定位：**离线兜底**，不是鉴黄模型。只用于把「大面积裸露肤色」的素材打到 review，
 * 不做 block（避免木地板、沙滩、暖色灯光造成误杀），最终人工确认。
 * 生产建议同时配置 MEDIA_NSFW_URL 接入真实鉴黄模型。
 */
export async function skinHeuristic(buffer: Buffer): Promise<EngineSignal> {
  const sharp = loadSharp();
  if (!sharp) {
    return { engine: 'sharp', supported: false, action: 'pass', score: 0, labels: [], note: '未安装 sharp，无法做像素级检查' };
  }
  try {
    const { data, info } = await sharp(buffer)
      .resize(64, 64, { fit: 'inside' })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const channels = Number(info.channels || 3);
    const pixels = Math.max(1, Math.floor(data.length / channels));
    let skin = 0;
    for (let i = 0; i < data.length; i += channels) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      if (r > 95 && g > 40 && b > 20 && r > g && r > b && r - g > 15 && max - min > 15) skin += 1;
    }
    const ratio = skin / pixels;
    const reviewAt = Number(env('MEDIA_SKIN_REVIEW_RATIO', '0.55'));
    const labels = ratio >= reviewAt ? ['肤色占比偏高', '疑似裸露'] : [];
    const action: MediaAction = ratio >= reviewAt ? 'review' : 'pass';
    return {
      engine: 'heuristic',
      supported: true,
      action,
      score: Math.min(100, Math.round(ratio * 120)),
      labels,
      note: `肤色像素占比 ${(ratio * 100).toFixed(1)}%（阈值 ${(reviewAt * 100).toFixed(0)}%）`,
    };
  } catch (e: any) {
    return {
      engine: 'heuristic',
      supported: false,
      action: 'pass',
      score: 0,
      labels: [],
      note: `图片解码失败：${e?.message || e}`,
    };
  }
}

/** 图片元信息（宽高），顺带验证文件可解码 */
export async function imageMeta(buffer: Buffer): Promise<{ width?: number; height?: number; ok: boolean; note?: string }> {
  const sharp = loadSharp();
  if (!sharp) return { ok: false, note: '未安装 sharp' };
  try {
    const m = await sharp(buffer).metadata();
    return { width: m.width, height: m.height, ok: true };
  } catch (e: any) {
    return { ok: false, note: `图片解码失败：${e?.message || e}` };
  }
}

function loadSharp(): any | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require('sharp');
  } catch {
    return null;
  }
}

/* ==================== 外部鉴黄 / 内容安全接口 ==================== */

export function nsfwConfigured(): boolean {
  return !!env('MEDIA_NSFW_URL');
}

/**
 * 外部内容安全接口（可对接云厂商鉴黄 / 自建模型网关）。
 *
 * 请求：POST MEDIA_NSFW_URL
 *   { type: 'image'|'video', imageBase64, mimeType, labels?: [] }
 * 兼容响应（任选其一）：
 *   { action, score, labels } / { data: { action, score, labels } } / { result: { suggestion, score } }
 * 未配置时返回 supported:false，绝不默认放行。
 */
export async function nsfwSignal(buffer: Buffer, mimeType = 'image/jpeg'): Promise<EngineSignal> {
  const url = env('MEDIA_NSFW_URL');
  if (!url) {
    return {
      engine: 'nsfw-api',
      supported: false,
      action: 'pass',
      score: 0,
      labels: [],
      note: '未配置 MEDIA_NSFW_URL，跳过错色情识别（建议生产接入鉴黄服务）',
    };
  }
  const fetchImpl: any = (globalThis as any).fetch;
  if (typeof fetchImpl !== 'function') {
    return { engine: 'nsfw-api', supported: false, action: 'pass', score: 0, labels: [], note: '当前 Node 不支持 fetch' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Number(env('MEDIA_NSFW_TIMEOUT_MS', '15000')));
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(env('MEDIA_NSFW_TOKEN') ? { authorization: `Bearer ${env('MEDIA_NSFW_TOKEN')}` } : {}),
      },
      body: JSON.stringify({ type: 'image', mimeType, imageBase64: buffer.toString('base64'), url }),
      signal: controller.signal,
    });
    const text = await res.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (!res.ok) {
      return {
        engine: 'nsfw-api',
        supported: true,
        action: 'review',
        score: 60,
        labels: ['鉴黄接口异常'],
        note: `HTTP ${res.status}：${String(text).slice(0, 200)}`,
      };
    }
    const body = json?.data || json?.result || json || {};
    const raw = String(body.action || body.suggestion || body.label || '').toLowerCase();
    const score = Number(body.score ?? body.confidence ?? body.probability ?? 0);
    const labels: string[] = Array.isArray(body.labels) ? body.labels.map(String) : [];
    let action: MediaAction = 'pass';
    if (/(block|reject|porn|nsfw|sexy|色情|违规)/.test(raw)) action = 'block';
    else if (/(review|suspect|suspicious|manual|人工)/.test(raw)) action = 'review';
    if (Number.isFinite(score)) {
      const blockAt = Number(env('MEDIA_NSFW_BLOCK_SCORE', '0.85'));
      const reviewAt = Number(env('MEDIA_NSFW_REVIEW_SCORE', '0.6'));
      if (score >= blockAt) action = stricter(action, 'block');
      else if (score >= reviewAt) action = stricter(action, 'review');
    }
    return {
      engine: 'nsfw-api',
      supported: true,
      action,
      score: Number.isFinite(score) ? Math.round(score * 100) : action === 'pass' ? 0 : 60,
      labels,
      note: raw ? `接口判定：${raw}` : '接口未返回明确判定',
    };
  } catch (e: any) {
    const aborted = e?.name === 'AbortError';
    return {
      engine: 'nsfw-api',
      supported: true,
      action: 'review',
      score: 60,
      labels: ['鉴黄接口不可达'],
      note: aborted ? '鉴黄接口超时' : `鉴黄接口调用失败：${e?.message || e}`,
    };
  } finally {
    clearTimeout(timer);
  }
}

/* ==================== OCR ==================== */

export function ocrBin(): string {
  return env('OCR_BIN', 'tesseract');
}

export async function ocrAvailable(): Promise<boolean> {
  return binaryAvailable(ocrBin(), ['--version']);
}

/** 图片 OCR：识别画面文字，供敏感词库复核「图里写的字」 */
export async function ocrText(filePath: string): Promise<{ supported: boolean; text?: string; note?: string }> {
  const bin = ocrBin();
  try {
    const { stdout } = await execFileAsync(bin, [filePath, 'stdout', '-l', env('OCR_LANG', 'chi_sim+eng')], {
      timeout: Number(env('OCR_TIMEOUT_MS', '30000')),
      maxBuffer: 8 * 1024 * 1024,
    });
    return { supported: true, text: String(stdout || '').trim() };
  } catch (e: any) {
    if (e?.code === 'ENOENT') {
      return { supported: false, note: `未安装 OCR 引擎（${bin}）：设置 OCR_BIN 或安装 tesseract-ocr` };
    }
    return { supported: true, text: '', note: `OCR 失败：${String(e?.message || e).slice(0, 200)}` };
  }
}

/* ==================== ASR ==================== */

export function asrConfigured(): boolean {
  return !!env('ASR_API_URL');
}

/**
 * 语音转写（Whisper 兼容：POST multipart 到 ASR_API_URL）。
 * 未配置时 supported:false，视频/音频审核会退化为「只查画面 + 人工确认」。
 */
export async function asrText(audioPath: string): Promise<{ supported: boolean; text?: string; note?: string }> {
  const url = env('ASR_API_URL');
  if (!url) return { supported: false, note: '未配置 ASR_API_URL，跳过语音转写' };
  const g: any = globalThis;
  if (typeof g.FormData !== 'function' || typeof g.Blob !== 'function') {
    return { supported: false, note: '当前 Node 不支持 FormData/Blob，请升级到 Node 18+' };
  }
  try {
    const buf = await readFile(audioPath);
    const form = new g.FormData();
    form.append('file', new g.Blob([buf], { type: 'audio/mpeg' }), 'audio.mp3');
    form.append('model', env('ASR_MODEL', 'whisper-1'));
    if (env('ASR_LANGUAGE')) form.append('language', env('ASR_LANGUAGE'));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Number(env('ASR_TIMEOUT_MS', '120000')));
    try {
      const res = await fetchFunc()(url, {
        method: 'POST',
        headers: env('ASR_API_KEY') ? { authorization: `Bearer ${env('ASR_API_KEY')}` } : undefined,
        body: form as any,
        signal: controller.signal,
      });
      const text = await res.text();
      if (!res.ok) return { supported: true, text: '', note: `ASR HTTP ${res.status}：${text.slice(0, 200)}` };
      let json: any = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }
      return { supported: true, text: String(json?.text || json?.data?.text || '').trim() };
    } finally {
      clearTimeout(timer);
    }
  } catch (e: any) {
    return { supported: true, text: '', note: `ASR 调用失败：${String(e?.message || e).slice(0, 200)}` };
  }
}

function fetchFunc(): any {
  const f = (globalThis as any).fetch;
  if (typeof f !== 'function') throw new Error('当前 Node 不支持 fetch');
  return f;
}
