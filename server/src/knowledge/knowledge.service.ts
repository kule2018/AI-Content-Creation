import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';
import { KnowledgeEntry } from './entities/knowledge-entry.entity';
import { CreateKnowledgeDto, KnowledgeQueryDto, UpdateKnowledgeDto } from './dto/knowledge.dto';
import { toPageResult, toSkipTake } from '../common/pagination';
import { AuditService } from '../common/audit/audit.service';
import { TeamsService } from '../auth/teams.service';
import { AiService } from '../ai/ai.service';

const TYPE_LABELS: Record<string, string> = {
  brand: '品牌调性',
  product: '产品信息',
  faq: '常见问题',
  policy: '合规话术',
  other: '参考',
};

/** 注入 Prompt 的单条知识长度上限，避免把上下文撑爆 */
const MAX_ENTRY_CHARS = 300;

/**
 * 品牌知识库。
 *
 * 不是向量检索，而是「关键词 + 权重」的轻量匹配：
 * 命中标题 / 标签 / 优先级的条目，按分数取前 N 条拼成事实参考块交给模型。
 * 好处是零外部依赖、可解释（能说清为什么注入了这条），对品牌话术场景足够。
 */
@Injectable()
export class KnowledgeService {
  constructor(
    @InjectRepository(KnowledgeEntry) private readonly repo: Repository<KnowledgeEntry>,
    private readonly audit: AuditService,
    private readonly teams: TeamsService,
    private readonly ai: AiService,
  ) {}

  async list(query: KnowledgeQueryDto) {
    const qb = this.repo.createQueryBuilder('k');
    if (query.teamId) {
      const tids = await this.teams.scopeIds(Number(query.teamId));
      qb.andWhere(new Brackets((w) => w.where('k.teamId IS NULL').orWhere('k.teamId IN (:...tids)', { tids })));
    }
    if (query.type) qb.andWhere('k.type = :type', { type: query.type });
    if (query.keyword) {
      qb.andWhere(
        new Brackets((w) => {
          w.where('k.title LIKE :kw', { kw: `%${query.keyword}%` })
            .orWhere('k.content LIKE :kw', { kw: `%${query.keyword}%` })
            .orWhere('k.tags LIKE :kw', { kw: `%${query.keyword}%` });
        }),
      );
    }
    const { skip, take } = toSkipTake(query);
    const [rows, total] = await qb
      .orderBy('k.priority', 'DESC')
      .addOrderBy('k.id', 'DESC')
      .skip(skip)
      .take(take)
      .getManyAndCount();
    return toPageResult(rows.map((r) => this.toView(r)), total, query);
  }

  async create(dto: CreateKnowledgeDto, operator?: { userId?: number; userName?: string }) {
    const embedding = await this.embedText(dto.title, dto.content, dto.tags);
    const saved = await this.repo.save(
      this.repo.create({
        teamId: dto.teamId ?? null,
        type: dto.type || 'other',
        title: dto.title,
        content: dto.content,
        tags: dto.tags || null,
        priority: dto.priority ?? 0,
        enabled: dto.enabled ?? true,
        embedding,
        createdBy: operator?.userName || null,
      }),
    );
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'knowledge.create',
      targetType: 'knowledge',
      targetId: saved.id,
      detail: { title: saved.title, type: saved.type, teamId: saved.teamId },
    });
    return this.toView(saved);
  }

  async update(id: number, dto: UpdateKnowledgeDto, operator?: { userId?: number; userName?: string }) {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('知识条目不存在');
    const fields: (keyof UpdateKnowledgeDto)[] = ['type', 'title', 'content', 'tags', 'priority', 'enabled'];
    for (const f of fields) {
      if (dto[f] !== undefined) (row as any)[f] = dto[f];
    }
    // 标题/正文/标签任一变更时重新向量化（失败则保留旧向量，检索降级）
    if (dto.title !== undefined || dto.content !== undefined || dto.tags !== undefined) {
      row.embedding = await this.embedText(row.title, row.content, row.tags);
    }
    const saved = await this.repo.save(row);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'knowledge.update',
      targetType: 'knowledge',
      targetId: id,
      detail: { ...dto },
    });
    return this.toView(saved);
  }

  async remove(id: number, operator?: { userId?: number; userName?: string }) {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('知识条目不存在');
    await this.repo.delete(id);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'knowledge.delete',
      targetType: 'knowledge',
      targetId: id,
      detail: { title: row.title },
    });
    return { id };
  }

  /** 关键词 + 权重匹配：返回命中的条目（按分数倒序） */
  async match(teamId: number | null | undefined, text: string, limit = 3) {    const qb = this.repo.createQueryBuilder('k').where('k.enabled = :enabled', { enabled: true });
    if (teamId) {
      qb.andWhere(new Brackets((w) => w.where('k.teamId IS NULL').orWhere('k.teamId = :teamId', { teamId })));
    } else {
      qb.andWhere('k.teamId IS NULL');
    }
    const rows = await qb.getMany();
    if (!rows.length) return [];

    const hay = String(text || '').toLowerCase();
    const scored = rows
      .map((row) => ({ row, score: this.scoreOf(row, hay) }))
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, Math.max(1, Math.min(10, limit)));
    return scored.map((s) => this.toView(s.row));
  }

  /** 语义相似检索：优先用向量余弦相似度，未向量化或无命中时降级为关键词匹配 */
  async similar(query: string, topK = 5, teamId?: number | null) {
    const qb = this.repo.createQueryBuilder('k').where('k.enabled = :e', { e: true });
    if (teamId) {
      qb.andWhere(new Brackets((w) => w.where('k.teamId IS NULL').orWhere('k.teamId = :tid', { tid: teamId })));
    } else {
      qb.andWhere('k.teamId IS NULL');
    }
    const rows = await qb.getMany();
    if (!rows.length) return [];

    const qVec = (await this.ai.embed([query || '']))[0];
    if (qVec && qVec.length) {
      const scored = rows
        .map((r) => ({ r, score: this.cosine(qVec, this.parseVec(r.embedding)) }))
        .filter((s) => s.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, Math.max(1, Math.min(20, topK)));
      return scored.map((s) => ({ ...this.toView(s.r), score: Number(s.score.toFixed(4)) }));
    }
    // 降级：关键词匹配
    return this.match(teamId, query, topK);
  }

  /** 生成前置事实块：没有命中返回空串，调用方无需判断 */
  async buildContext(
    teamId: number | null | undefined,
    text: string,
    limit = 3,
  ): Promise<{ text: string; ids: number[] }> {
    const hits = await this.match(teamId, text, limit);
    if (!hits.length) return { text: '', ids: [] };
    const lines = hits.map(
      (h) =>
        `· [${TYPE_LABELS[h.type] || '参考'}] ${h.title}：${String(h.content).slice(0, MAX_ENTRY_CHARS)}${
          String(h.content).length > MAX_ENTRY_CHARS ? '…' : ''
        }`,
    );
    return {
      text: `【品牌知识库参考｜只能使用以下事实，未提供的参数/价格/承诺请留空，不要编造】\n${lines.join('\n')}`,
      ids: hits.map((h) => h.id),
    };
  }

  /* ==================== 内部 ==================== */

  /** 向量化文本：组合标题/正文/标签生成嵌入；异常时返回 null（检索降级关键词） */
  private async embedText(title: string, content: string, tags?: string | null): Promise<string | null> {
    try {
      const vecs = await this.ai.embed([`${title || ''}\n${content || ''}\n${tags || ''}`]);
      return vecs[0] ? JSON.stringify(vecs[0]) : null;
    } catch {
      return null;
    }
  }

  /** 余弦相似度（按最短维计算，处理不同模型维度不一致） */
  private cosine(a: number[], b: number[]): number {
    const n = Math.min(a.length, b.length);
    if (!n) return 0;
    let dot = 0;
    let na = 0;
    let nb = 0;
    for (let i = 0; i < n; i += 1) {
      dot += a[i] * b[i];
      na += a[i] * a[i];
      nb += b[i] * b[i];
    }
    if (!na || !nb) return 0;
    return dot / (Math.sqrt(na) * Math.sqrt(nb));
  }

  private parseVec(raw?: string | null): number[] {
    if (!raw) return [];
    try {
      const v = JSON.parse(raw);
      return Array.isArray(v) ? v.map(Number) : [];
    } catch {
      return [];
    }
  }

  /** 命中打分：标签 4 分、标题片段 5 分、标题二元组 3 分、优先级直接累加 */
  private scoreOf(row: KnowledgeEntry, hay: string): number {
    let score = Number(row.priority || 0);
    const tags = String(row.tags || '')
      .split(/[,，、;；\s]+/)
      .map((t) => t.trim().toLowerCase())
      .filter((t) => t.length >= 2);
    for (const tag of tags) if (hay.includes(tag)) score += 4;

    const parts = String(row.title || '')
      .split(/[\s,，、;；|/]+/)
      .map((t) => t.trim().toLowerCase())
      .filter((t) => t.length >= 2);
    for (const p of parts) if (hay.includes(p)) score += 5;

    // 中文标题常是短语，用二元组再兜一层：命中 ≥2 个二元组才算相关
    const title = String(row.title || '').toLowerCase();
    if (title.length >= 2) {
      let hit = 0;
      const seen = new Set<string>();
      for (let i = 0; i + 2 <= title.length; i += 1) {
        const gram = title.slice(i, i + 2);
        if (seen.has(gram)) continue;
        seen.add(gram);
        if (hay.includes(gram)) hit += 1;
      }
      if (hit >= 2) score += 3;
    }
    return score;
  }

  private toView(r: KnowledgeEntry) {
    return {
      id: r.id,
      teamId: r.teamId,
      type: r.type,
      typeLabel: TYPE_LABELS[r.type] || r.type,
      title: r.title,
      content: r.content,
      tags: r.tags,
      priority: r.priority,
      enabled: r.enabled,
      createdBy: r.createdBy,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };
  }
}
