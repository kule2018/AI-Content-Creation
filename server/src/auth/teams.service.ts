import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Team } from './entities/team.entity';

/**
 * 团队作用域（多租户强化）。
 * 团队是树形结构：父团队的成员可以看到自身及全部子孙团队的数据。
 * 各业务列表查询时用 scopeIds() 把单个 teamId 展开成「团队 + 子孙」的 ID 集合，
 * 避免逐层查询，也保证数据隔离规则在全局一致。
 */
@Injectable()
export class TeamsService {
  /**
   * 团队树缓存：scopeIds() 被几乎所有列表 / 详情接口调用，
   * 每次都全表 find 会成为高频请求下的固定热点。团队结构变更极少，
   * 用 10s TTL 换取「变更后最多 10 秒内生效」，不影响租户隔离正确性。
   */
  private treeCache: { at: number; rows: Team[] } | null = null;
  private static readonly TREE_TTL_MS = 10_000;

  constructor(@InjectRepository(Team) private readonly repo: Repository<Team>) {}

  private async tree(): Promise<Team[]> {
    const now = Date.now();
    if (this.treeCache && now - this.treeCache.at < TeamsService.TREE_TTL_MS) return this.treeCache.rows;
    const rows = await this.repo.find();
    this.treeCache = { at: now, rows };
    return rows;
  }

  /** 团队列表（扁平，含 parentId，前端可自行构树） */
  async list() {
    return this.repo.find({ order: { id: 'ASC' } });
  }

  /**
   * 团队及其全部子孙团队的 ID 集合。
   * @param teamId 团队 ID
   * @returns number[]，至少包含 teamId 自身
   */
  async scopeIds(teamId: number): Promise<number[]> {
    const all = await this.tree();
    const childrenMap = new Map<number, number[]>();
    for (const t of all) {
      if (!t.parentId) continue;
      const list = childrenMap.get(t.parentId) || [];
      list.push(t.id);
      childrenMap.set(t.parentId, list);
    }
    const out: number[] = [];
    const stack = [teamId];
    const seen = new Set<number>();
    while (stack.length) {
      const id = stack.pop()!;
      if (seen.has(id)) continue;
      seen.add(id);
      out.push(id);
      for (const c of childrenMap.get(id) || []) stack.push(c);
    }
    return out.length ? out : [teamId];
  }
}
