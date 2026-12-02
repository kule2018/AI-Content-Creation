import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';
import { TrendingTopic } from './entities/trending-topic.entity';
import { PlatformRuleUpdate } from '../compliance/entities/platform-rule-update.entity';
import { CreateTrendingTopicDto, TrendingTopicQueryDto, UpdateTrendingTopicDto } from './dto/topic.dto';
import { toPageResult, toSkipTake } from '../common/pagination';
import { AuditService } from '../common/audit/audit.service';
import { TeamsService } from '../auth/teams.service';
import { ContentService } from '../content/content.service';
import { assertTeam } from '../auth/tenant';
import type { RequestUser } from '../auth/jwt.strategy';

@Injectable()
export class TopicsService {
  constructor(
    @InjectRepository(TrendingTopic) private readonly repo: Repository<TrendingTopic>,
    @InjectRepository(PlatformRuleUpdate) private readonly ruleRepo: Repository<PlatformRuleUpdate>,
    private readonly audit: AuditService,
    private readonly teams: TeamsService,
    private readonly contents: ContentService,
  ) {}

  async list(query: TrendingTopicQueryDto) {
    const qb = this.repo.createQueryBuilder('t');
    if (query.teamId) {
      const tids = await this.teams.scopeIds(Number(query.teamId));
      qb.andWhere('t.teamId IN (:...tids)', { tids });
    }
    if (query.platform && query.platform !== '*') qb.andWhere('t.platform = :p', { p: query.platform });
    if (query.status) qb.andWhere('t.status = :s', { s: query.status });
    if (query.keyword) {
      qb.andWhere(
        new Brackets((w) =>
          w.where('t.title LIKE :kw', { kw: `%${query.keyword}%` }).orWhere('t.note LIKE :kw', { kw: `%${query.keyword}%` }),
        ),
      );
    }
    const { skip, take } = toSkipTake(query);
    const [rows, total] = await qb
      .orderBy('t.heat', 'DESC')
      .addOrderBy('t.id', 'DESC')
      .skip(skip)
      .take(take)
      .getManyAndCount();
    return toPageResult(rows.map((r) => this.toView(r)), total, query);
  }

  /** 热门选题灵感：active + 未过期，按热度取 Top N */
  async hotList(teamId?: number, limit = 20) {
    const qb = this.repo
      .createQueryBuilder('t')
      .where('t.status = :s', { s: 'active' })
      .andWhere('(t.expiredAt IS NULL OR t.expiredAt > :now)', { now: new Date() });
    if (teamId) {
      const tids = await this.teams.scopeIds(Number(teamId));
      qb.andWhere('t.teamId IN (:...tids)', { tids });
    }
    const rows = await qb.orderBy('t.heat', 'DESC').addOrderBy('t.id', 'DESC').limit(limit).getMany();
    return rows.map((r) => this.toView(r));
  }

  /** 选题详情（带租户归属校验） */
  async detail(id: number, user?: RequestUser) {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('选题不存在');
    await assertTeam(user, row.teamId, this.teams, '无权查看其他团队的选题');
    return this.toView(row);
  }

  async create(dto: CreateTrendingTopicDto, operator?: { userId?: number; userName?: string }) {
    const saved = await this.repo.save(
      this.repo.create({
        teamId: dto.teamId ?? null,
        title: dto.title,
        description: dto.description || null,
        tags: this.normalizeTags(dto.tags),
        platform: dto.platform || '*',
        source: dto.source || 'manual',
        // 前端字段 hotScore 与后端历史字段 heat 统一落到 heat 列
        heat: dto.hotScore ?? dto.heat ?? 0,
        url: dto.url || null,
        status: dto.status || 'active',
        note: dto.note || null,
        expiredAt: dto.expiredAt ? new Date(dto.expiredAt) : null,
        createdBy: operator?.userName || null,
      }),
    );
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'topic.create',
      targetType: 'topic',
      targetId: saved.id,
      detail: { title: saved.title },
    });
    return this.toView(saved);
  }

  async update(
    id: number,
    dto: UpdateTrendingTopicDto,
    operator?: { userId?: number; userName?: string },
    user?: RequestUser,
  ) {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('选题不存在');
    await assertTeam(user, row.teamId, this.teams, '无权修改其他团队的选题');
    const fields: (keyof UpdateTrendingTopicDto)[] = ['title', 'description', 'platform', 'source', 'heat', 'url', 'status', 'note', 'teamId'];
    for (const f of fields) {
      if (dto[f] !== undefined) (row as any)[f] = dto[f];
    }
    if (dto.hotScore !== undefined) row.heat = dto.hotScore;
    if (dto.tags !== undefined) row.tags = this.normalizeTags(dto.tags);
    if (dto.expiredAt !== undefined) row.expiredAt = dto.expiredAt ? new Date(dto.expiredAt) : null;
    const saved = await this.repo.save(row);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'topic.update',
      targetType: 'topic',
      targetId: id,
    });
    return this.toView(saved);
  }

  async remove(
    id: number,
    operator?: { userId?: number; userName?: string },
    user?: RequestUser,
  ) {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('选题不存在');
    await assertTeam(user, row.teamId, this.teams, '无权删除其他团队的选题');
    await this.repo.delete(id);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'topic.delete',
      targetType: 'topic',
      targetId: id,
    });
    return { id };
  }

  /** 从平台规则更新导入为选题灵感（source=rule_import，去重） */
  async importFromRules(teamId?: number, platform?: string, limit = 50) {
    const qb = this.ruleRepo.createQueryBuilder('r');
    if (platform && platform !== '*') qb.andWhere('r.platform = :p', { p: platform });
    const take = Math.max(1, Math.min(200, Number(limit) || 50));
    const rules = await qb.orderBy('r.publishedAt', 'DESC').limit(take).getMany();
    let imported = 0;
    for (const r of rules) {
      const exists = await this.repo.findOne({
        where: { source: 'rule_import', title: r.title, teamId: teamId ?? null },
      });
      if (exists) continue;
      await this.repo.save(
        this.repo.create({
          teamId: teamId ?? null,
          title: r.title,
          description: r.summary || null,
          tags: null,
          platform: r.platform,
          source: 'rule_import',
          heat: 50,
          url: r.url || null,
          status: 'active',
          note: r.summary || null,
          expiredAt: null,
          createdBy: 'system',
        }),
      );
      imported += 1;
    }
    return { imported };
  }

  /**
   * 前端「抓取热点选题」入口：兼容 body 传参（platform / days / limit），
   * 实际数据源仍是合规中心的平台规则更新（不伪造平台热榜）。
   */
  async importHot(dto: { platform?: string; days?: number; limit?: number }, teamId?: number) {
    const res = await this.importFromRules(teamId, dto?.platform, dto?.limit ?? 20);
    return { ...res, days: dto?.days ?? 7 };
  }

  /**
   * 采纳选题为内容草稿：直接在创作台生成一条 draft，
   * 标题取选题、正文取说明 / 备注，标签继承选题标签，进入正常「提交审核 → 通过 → 发布」链路。
   */
  async adopt(
    id: number,
    operator?: { userId?: number; userName?: string },
    user?: RequestUser,
  ) {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('选题不存在');
    await assertTeam(user, row.teamId, this.teams, '无权采纳其他团队的选题');
    const content = await this.contents.create(
      {
        teamId: row.teamId ?? undefined,
        title: row.title,
        body: row.description || row.note || `选题：${row.title}`,
        topic: row.title,
        tags: this.parseTags(row.tags),
        mediaType: 'text',
      } as any,
      operator,
      user,
    );
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'topic.adopt',
      targetType: 'topic',
      targetId: id,
      detail: { contentId: content.id },
    });
    return { ok: true, topicId: id, contentId: content.id, title: content.title };
  }

  private toView(r: TrendingTopic) {
    return {
      id: r.id,
      teamId: r.teamId,
      title: r.title,
      description: r.description,
      tags: this.parseTags(r.tags),
      platform: r.platform,
      source: r.source,
      heat: r.heat,
      // 前端字段名 hotScore：与 heat 同义，避免两套命名不一致
      hotScore: r.heat,
      url: r.url,
      status: r.status,
      note: r.note,
      expiredAt: r.expiredAt,
      createdBy: r.createdBy,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };
  }

  /** 标签规范化：去空白 + 小写 + 去重，空则返回 null */
  private normalizeTags(tags?: string[]): string | null {
    const clean = (tags || []).map((t) => String(t || '').trim().toLowerCase()).filter(Boolean);
    return clean.length ? JSON.stringify(Array.from(new Set(clean))) : null;
  }

  private parseTags(raw?: string): string[] {
    if (!raw) return [];
    try {
      const v = JSON.parse(raw);
      return Array.isArray(v) ? v.map(String) : [];
    } catch {
      return [];
    }
  }
}
