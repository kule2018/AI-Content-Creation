import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { SensitiveWord } from './entities/sensitive-word.entity';

/** 兜底词库：DB 为空时仍保证基础风控不失效 */
const DEFAULT_WORDS: { word: string; level: 'low' | 'medium' | 'high'; action: string; category: string }[] = [
  { word: '退款', level: 'high', action: 'block', category: 'abuse' },
  { word: '投诉', level: 'high', action: 'block', category: 'abuse' },
  { word: '举报', level: 'high', action: 'block', category: 'abuse' },
  { word: '维权', level: 'high', action: 'block', category: 'abuse' },
  { word: '疗效', level: 'high', action: 'block', category: 'ad' },
  { word: '治愈', level: 'high', action: 'block', category: 'ad' },
  { word: '根治', level: 'high', action: 'block', category: 'ad' },
  { word: '未成年', level: 'high', action: 'block', category: 'political' },
  { word: '虚假宣传', level: 'medium', action: 'review', category: 'ad' },
  { word: '骗子', level: 'medium', action: 'review', category: 'abuse' },
  { word: '加微信', level: 'medium', action: 'review', category: 'ad' },
  { word: '私聊', level: 'medium', action: 'review', category: 'ad' },
  { word: '代购', level: 'medium', action: 'review', category: 'ad' },
  { word: '刷单', level: 'high', action: 'block', category: 'abuse' },
];

export interface WordHit {
  word: string;
  level: 'low' | 'medium' | 'high';
  action: string;
  category: string;
}

/** 检测命中的明细：带出现次数与全部位置，前端可直接高亮 */
export interface ScanHit extends WordHit {
  count: number;
  positions: number[];
}

/** 单条文本的合规预检结果 */
export interface ScanResult {
  text: string;
  level: 'low' | 'medium' | 'high';
  /** 风险分 0~100（高 45 / 中 20 / 低 8 叠加，封顶 100） */
  score: number;
  /** 建议动作：通过 / 转人工 / 打码 / 禁止发布 */
  action: 'pass' | 'review' | 'mask' | 'block';
  hits: ScanHit[];
  /** 命中词打码后的文本（mask=true 时返回） */
  maskedText?: string;
  summary: string;
}

/** 批量导入结果 */
export interface BulkImportResult {
  created: number;
  duplicates: string[];
  invalid: string[];
}

const LEVEL_WEIGHT: Record<string, number> = { high: 45, medium: 20, low: 8 };

/**
 * 敏感词服务：可维护词库 + 文本匹配 + 风险评分。
 * 命中结果带 60s 缓存；DB 为空时回退到内置兜底词库，确保基础风控始终有效。
 */
@Injectable()
export class SensitiveWordService {
  private readonly logger = new Logger(SensitiveWordService.name);
  private cache: { words: SensitiveWord[]; expireAt: number } | null = null;

  constructor(@InjectRepository(SensitiveWord) private readonly repo: Repository<SensitiveWord>) {}

  /**
   * 词库列表：管理员不传 teamId 看全量；指定团队时看「平台通用 + 该团队」。
   */
  async list(teamId?: number): Promise<SensitiveWord[]> {
    if (teamId === undefined) return this.repo.find({ order: { level: 'ASC', id: 'DESC' } });
    return this.repo.find({
      where: [{ teamId: IsNull() }, { teamId }],
      order: { level: 'ASC', id: 'DESC' },
    });
  }

  async create(dto: Partial<SensitiveWord>): Promise<SensitiveWord> {
    const row = this.repo.create({
      category: dto.category || 'other',
      word: dto.word!,
      level: dto.level || 'medium',
      action: dto.action || 'review',
      enabled: dto.enabled ?? true,
      teamId: dto.teamId ?? null,
    });
    const saved = await this.repo.save(row);
    this.cache = null;
    return saved;
  }

  async update(id: number, dto: Partial<SensitiveWord>): Promise<SensitiveWord | null> {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) return null;
    Object.assign(row, dto);
    const saved = await this.repo.save(row);
    this.cache = null;
    return saved;
  }

  async remove(id: number): Promise<{ id: number }> {
    await this.repo.delete(id);
    this.cache = null;
    return { id };
  }

  /** 取生效中的词表（带缓存） */
  private async load(): Promise<SensitiveWord[]> {
    if (this.cache && this.cache.expireAt > Date.now()) return this.cache.words;
    const rows = await this.repo.find({ where: { enabled: true } });
    const words = rows.length ? rows : DEFAULT_WORDS.map((d) => this.repo.create({ ...d, enabled: true }));
    this.cache = { words, expireAt: Date.now() + 60_000 };
    return words;
  }

  /**
   * 团队可见词表：
   *  - 指定 teamId → 平台通用词（teamId 为空）+ 该团队词库；
   *  - 未指定 → 只用平台通用词，避免把别家团队的私有词库套到当前内容上。
   */
  private scope(words: SensitiveWord[], teamId?: number): SensitiveWord[] {
    if (teamId === undefined || teamId === null) {
      return words.filter((w) => w.teamId === null || w.teamId === undefined);
    }
    return words.filter(
      (w) => w.teamId === null || w.teamId === undefined || Number(w.teamId) === Number(teamId),
    );
  }

  /** 文本匹配，返回命中的词 */
  async match(text: string, opts: { teamId?: number } = {}): Promise<WordHit[]> {
    if (!text) return [];
    const words = this.scope(await this.load(), opts.teamId);
    const hits: WordHit[] = [];
    for (const w of words) {
      if (text.includes(w.word)) {
        hits.push({ word: w.word, level: w.level as any, action: w.action, category: w.category });
      }
    }
    return hits;
  }

  /**
   * 文本风险评分。
   *  - 任意 high 级命中 → high（禁止 / 熔断）
   *  - 有 medium 命中 → medium（转人工）
   *  - 仅 low → low
   */
  async score(
    text: string,
    opts: { teamId?: number } = {},
  ): Promise<{ level: 'low' | 'medium' | 'high'; hits: WordHit[] }> {
    const hits = await this.match(text, opts);
    if (!hits.length) return { level: 'low', hits: [] };
    const hasHigh = hits.some((h) => h.level === 'high');
    const hasMed = hits.some((h) => h.level === 'medium');
    return { level: hasHigh ? 'high' : hasMed ? 'medium' : 'low', hits };
  }

  /**
   * 发布前合规预检：命中词 + 出现位置 + 风险分 + 建议动作（可选打码文本）。
   * 与发布链路共用同一份词库缓存，改词后 60s 内全局生效。
   */
  async scan(text: string, opts: { mask?: boolean; teamId?: number } = {}): Promise<ScanResult> {
    const source = String(text ?? '');
    if (!source.trim()) {
      return { text: source, level: 'low', score: 0, action: 'pass', hits: [], summary: '文本为空，无需检测' };
    }

    const words = this.scope(await this.load(), opts.teamId);
    const hits: ScanHit[] = [];
    for (const w of words) {
      const positions = findPositions(source, w.word);
      if (!positions.length) continue;
      hits.push({
        word: w.word,
        level: w.level as any,
        action: w.action,
        category: w.category,
        count: positions.length,
        positions,
      });
    }

    const result: ScanResult = {
      text: source,
      level: aggregateLevel(hits),
      score: Math.min(100, hits.reduce((sum, h) => sum + (LEVEL_WEIGHT[h.level] || 0), 0)),
      action: aggregateAction(hits),
      hits,
      summary: '',
    };
    result.summary = buildSummary(result);
    if (opts.mask) result.maskedText = maskText(source, hits);
    return result;
  }

  /**
   * 批量导入敏感词。
   * 每行格式：`词` 或 `词,类别,等级,处置`（逗号支持中英文，也可用制表符）。
   * 已存在的词计入 duplicates，格式不合法（如等级 / 处置非法）计入 invalid，均不阻塞其余行入库。
   */
  async bulkImport(
    dto: {
      words: string;
      level?: string;
      action?: string;
      category?: string;
      enabled?: boolean;
    },
    teamId?: number,
  ): Promise<BulkImportResult> {
    const lines = String(dto.words || '')
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!lines.length) return { created: 0, duplicates: [], invalid: [] };

    // 去重只看「平台通用 + 目标团队」，避免 A 团队导入过的词挡住 B 团队导入
    const existing = teamId
      ? await this.repo.find({ where: [{ teamId: IsNull() }, { teamId }] })
      : await this.repo.find({ where: { teamId: IsNull() } });
    const seen = new Set(existing.map((w) => String(w.word).trim()));
    const duplicates: string[] = [];
    const invalid: string[] = [];
    const rows: SensitiveWord[] = [];

    for (const line of lines) {
      const [word, category, level, action] = line.split(/[,，\t]/).map((s) => (s ?? '').trim());
      if (!word) continue;
      const finalLevel = (level || dto.level || 'medium').toLowerCase();
      const finalAction = (action || dto.action || 'review').toLowerCase();
      if (!['low', 'medium', 'high'].includes(finalLevel) || !['block', 'mask', 'review'].includes(finalAction)) {
        invalid.push(line);
        continue;
      }
      if (seen.has(word)) {
        duplicates.push(word);
        continue;
      }
      seen.add(word);
      rows.push(
        this.repo.create({
          word,
          category: category || dto.category || 'other',
          level: finalLevel as any,
          action: finalAction,
          enabled: dto.enabled ?? true,
          teamId: teamId ?? null,
        }),
      );
    }

    if (rows.length) {
      await this.repo.save(rows);
      this.cache = null;
    }
    this.logger.log(`敏感词批量导入：新增 ${rows.length}，重复 ${duplicates.length}，非法 ${invalid.length}`);
    return { created: rows.length, duplicates, invalid };
  }
}

/** 词在文本中出现的全部位置（不重叠） */
function findPositions(text: string, word: string): number[] {
  if (!word) return [];
  const out: number[] = [];
  let idx = text.indexOf(word);
  while (idx !== -1) {
    out.push(idx);
    idx = text.indexOf(word, idx + word.length);
  }
  return out;
}

function aggregateLevel(hits: ScanHit[]): 'low' | 'medium' | 'high' {
  if (hits.some((h) => h.level === 'high')) return 'high';
  if (hits.some((h) => h.level === 'medium')) return 'medium';
  return 'low';
}

/** 处置优先级：禁止 > 打码 > 转人工 > 通过 */
function aggregateAction(hits: ScanHit[]): ScanResult['action'] {
  if (hits.some((h) => h.action === 'block')) return 'block';
  if (hits.some((h) => h.action === 'mask')) return 'mask';
  if (hits.some((h) => h.action === 'review')) return 'review';
  return 'pass';
}

function buildSummary(r: ScanResult): string {
  if (!r.hits.length) return '未命中敏感词，可正常发布';
  const high = r.hits.filter((h) => h.level === 'high').length;
  const medium = r.hits.filter((h) => h.level === 'medium').length;
  const low = r.hits.length - high - medium;
  const parts = [high ? `高 ${high}` : '', medium ? `中 ${medium}` : '', low ? `低 ${low}` : ''].filter(Boolean);
  const actionText: Record<ScanResult['action'], string> = {
    block: '建议禁止发布并转人工复核',
    mask: '建议对命中词打码后再发布',
    review: '建议转人工复核后发布',
    pass: '可正常发布',
  };
  return `命中 ${r.hits.length} 个敏感词（${parts.join(' / ')}），${actionText[r.action]}`;
}

/** 打码：命中词按原长度替换为 *，保留文本结构便于二次编辑 */
function maskText(text: string, hits: ScanHit[]): string {
  let out = text;
  // 长词优先替换，避免短词先替换破坏长词的匹配位置
  const words = [...hits].sort((a, b) => b.word.length - a.word.length).map((h) => h.word);
  for (const word of words) {
    out = out.split(word).join('*'.repeat(Math.max(1, word.length)));
  }
  return out;
}
