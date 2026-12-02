import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';
import { Asset } from '../assets/entities/asset.entity';
import { Content } from '../content/entities/content.entity';
import { TrendingTopic } from '../topics/entities/trending-topic.entity';
import { TeamsService } from '../auth/teams.service';
import { tenantScope } from '../auth/tenant';
import type { RequestUser } from '../auth/jwt.strategy';
import { SearchQueryDto } from './dto/search.dto';

/** 安全解析标签 JSON（与素材/内容/选题的规范化存储保持一致） */
function parseTags(raw?: string | null): string[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.map((t) => String(t)).filter(Boolean) : [];
  } catch {
    return [];
  }
}

type TagRows = { type: 'asset' | 'content' | 'topic'; tags: string[] }[];

/**
 * 全局搜索 / 统一标签聚合（素材 / 内容 / 选题）。
 *
 * 三者 tags 字段均为 JSON 数组文本且已规范化小写，因此可统一检索与聚合；
 * 只读聚合，不写业务表。多租户下按 teamId 做团队隔离（父团队可见子孙团队）。
 */
@Injectable()
export class SearchService {
  constructor(
    @InjectRepository(Asset) private readonly assets: Repository<Asset>,
    @InjectRepository(Content) private readonly contents: Repository<Content>,
    @InjectRepository(TrendingTopic) private readonly topics: Repository<TrendingTopic>,
    private readonly teams: TeamsService,
  ) {}

  async search(dto: SearchQueryDto, user?: RequestUser) {
    const q = (dto.q || '').trim();
    const tag = (dto.tag || '').trim().toLowerCase();
    const pageSize = Math.min(dto.limit ?? 20, 100);
    const page = dto.page ?? 1;
    const allowed = dto.type ? [dto.type] : (['asset', 'content', 'topic'] as const);

    const tid = tenantScope(user, dto.teamId);
    const tids = tid ? await this.teams.scopeIds(Number(tid)) : null;

    const items: any[] = [];
    if (allowed.includes('asset')) items.push(...(await this.qAssets(q, tag, tids)).map(toAssetItem));
    if (allowed.includes('content')) items.push(...(await this.qContents(q, tag, tids)).map(toContentItem));
    if (allowed.includes('topic')) items.push(...(await this.qTopics(q, tag, tids)).map(toTopicItem));

    items.sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));

    const byType = { asset: 0, content: 0, topic: 0 };
    for (const it of items) byType[it.type] += 1;

    const total = items.length;
    const start = (page - 1) * pageSize;

    return {
      q,
      tag,
      type: dto.type ?? 'all',
      page,
      pageSize,
      total,
      items: items.slice(start, start + pageSize),
      byType,
    };
  }

  /** 统一标签云：跨素材/内容/选题聚合标签出现次数与按类型分布 */
  async tagsCloud(teamId?: string, user?: RequestUser) {
    const tid = tenantScope(user, teamId);
    const tids = tid ? await this.teams.scopeIds(Number(tid)) : null;

    const parts: TagRows = [
      { type: 'asset', tags: (await this.tagsRaw(this.assets, 'a', tids)).flat() },
      { type: 'content', tags: (await this.tagsRaw(this.contents, 'c', tids)).flat() },
      { type: 'topic', tags: (await this.tagsRaw(this.topics, 't', tids)).flat() },
    ];

    const map = new Map<string, { tag: string; count: number; byType: Record<string, number> }>();
    for (const p of parts) {
      for (const t of p.tags) {
        if (!t) continue;
        const cur = map.get(t) || { tag: t, count: 0, byType: { asset: 0, content: 0, topic: 0 } };
        cur.count += 1;
        cur.byType[p.type] += 1;
        map.set(t, cur);
      }
    }
    return [...map.values()].sort((a, b) => b.count - a.count).slice(0, 50);
  }

  /* ==================== 内部查询 ==================== */

  private applyWhere<T>(qb: any, alias: string, q: string, tag: string, tids: number[] | null, textCols: string[]) {
    if (tids) qb.andWhere(`${alias}.teamId IN (:...tids)`, { tids });
    if (q) {
      qb.andWhere(
        new Brackets((w: any) => {
          for (const col of textCols) w.orWhere(`${col} LIKE :q`, { q: `%${q}%` });
        }),
      );
    }
    if (tag) qb.andWhere(`LOWER(${alias}.tags) LIKE :tag`, { tag: `%${tag}%` });
  }

  private async qAssets(q: string, tag: string, tids: number[] | null) {
    const qb = this.assets.createQueryBuilder('a').where("a.status = 'active'");
    this.applyWhere(qb, 'a', q, tag, tids, ['a.name', 'a.tags', 'a.metadata']);
    return qb.orderBy('a.createdAt', 'DESC').take(200).getMany();
  }

  private async qContents(q: string, tag: string, tids: number[] | null) {
    const qb = this.contents.createQueryBuilder('c').where("c.reviewStatus <> 'deleted'");
    this.applyWhere(qb, 'c', q, tag, tids, ['c.title', 'c.body', 'c.tags', 'c.topic']);
    return qb.orderBy('c.createdAt', 'DESC').take(200).getMany();
  }

  private async qTopics(q: string, tag: string, tids: number[] | null) {
    const qb = this.topics.createQueryBuilder('t').where("t.status = 'active'");
    this.applyWhere(qb, 't', q, tag, tids, ['t.title', 't.description', 't.tags']);
    return qb.orderBy('t.createdAt', 'DESC').take(200).getMany();
  }

  private async tagsRaw(repo: Repository<any>, alias: string, tids: number[] | null): Promise<string[][]> {
    const qb = repo
      .createQueryBuilder(alias)
      .select(`${alias}.tags`, 'tags')
      .where(`${alias}.tags IS NOT NULL AND ${alias}.tags != '[]'`);
    if (tids) qb.andWhere(`${alias}.teamId IN (:...tids)`, { tids });
    const rows = await qb.getRawMany();
    return rows.map((r) => parseTags(r.tags));
  }
}

function toAssetItem(a: Asset): any {
  return {
    type: 'asset',
    id: a.id,
    title: a.name,
    subtitle: a.type,
    tags: parseTags(a.tags),
    createdAt: a.createdAt,
    to: '/assets',
  };
}

function toContentItem(c: Content): any {
  return {
    type: 'content',
    id: c.id,
    title: c.title,
    subtitle: c.mediaType,
    tags: parseTags(c.tags),
    createdAt: c.createdAt,
    to: '/create/content',
  };
}

function toTopicItem(t: TrendingTopic): any {
  return {
    type: 'topic',
    id: t.id,
    title: t.title,
    subtitle: t.platform,
    tags: parseTags(t.tags),
    createdAt: t.createdAt,
    to: '/topics',
  };
}
