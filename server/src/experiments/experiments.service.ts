import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Experiment } from './entities/experiment.entity';
import { ExperimentVariant } from './entities/experiment-variant.entity';
import { ExperimentMetric } from './entities/experiment-metric.entity';
import { CreateExperimentDto, ExperimentQueryDto, UpdateExperimentDto } from './dto/experiment.dto';
import { toPageResult, toSkipTake } from '../common/pagination';
import { AuditService } from '../common/audit/audit.service';
import { TeamsService } from '../auth/teams.service';
import { assertTeam } from '../auth/tenant';
import type { RequestUser } from '../auth/jwt.strategy';
import { AiService } from '../ai/ai.service';

@Injectable()
export class ExperimentsService {
  constructor(
    @InjectRepository(Experiment) private readonly repo: Repository<Experiment>,
    @InjectRepository(ExperimentVariant) private readonly vRepo: Repository<ExperimentVariant>,
    @InjectRepository(ExperimentMetric) private readonly mRepo: Repository<ExperimentMetric>,
    private readonly audit: AuditService,
    private readonly teams: TeamsService,
    private readonly ai: AiService,
  ) {}

  async list(query: ExperimentQueryDto) {
    const qb = this.repo.createQueryBuilder('e');
    if (query.teamId) {
      const tids = await this.teams.scopeIds(Number(query.teamId));
      qb.andWhere('e.teamId IN (:...tids)', { tids });
    }
    if (query.key) qb.andWhere('e.key = :k', { k: query.key });
    if (query.status) qb.andWhere('e.status = :s', { s: query.status });
    const { skip, take } = toSkipTake(query);
    const [rows, total] = await qb.orderBy('e.id', 'DESC').skip(skip).take(take).getManyAndCount();
    const items = await Promise.all(rows.map((r) => this.toView(r)));
    return toPageResult(items, total, query);
  }

  async detail(id: number, user?: RequestUser) {
    const row = await this.findAccessible(id, user);
    return this.toView(row);
  }

  /** 实验归属校验（IDOR 防护）：详情 / 更新 / 删除 / 指标都走这里 */
  private async findAccessible(id: number, user?: RequestUser, message = '无权访问其他团队的实验'): Promise<Experiment> {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('实验不存在');
    await assertTeam(user, row.teamId, this.teams, message);
    return row;
  }

  async create(dto: CreateExperimentDto, operator?: { userId?: number; userName?: string }) {
    if (!dto.variants?.length) throw new BadRequestException('至少需要一个变体');
    const total = dto.variants.reduce((s, v) => s + (v.trafficRatio ?? 0), 0);
    if (total !== 100) throw new BadRequestException('变体流量占比之和必须为 100');
    const exp = await this.repo.save(
      this.repo.create({
        teamId: dto.teamId ?? null,
        key: dto.key,
        name: dto.name,
        status: dto.status || 'draft',
        createdBy: operator?.userName || null,
      }),
    );
    for (const v of dto.variants) {
      await this.vRepo.save(
        this.vRepo.create({
          experimentId: exp.id,
          key: v.key,
          name: v.name,
          trafficRatio: v.trafficRatio ?? 0,
          payload: v.payload !== undefined ? JSON.stringify(v.payload) : null,
        }),
      );
    }
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'experiment.create',
      targetType: 'experiment',
      targetId: exp.id,
    });
    return this.toView(exp);
  }

  async update(
    id: number,
    dto: UpdateExperimentDto,
    operator?: { userId?: number; userName?: string },
    user?: RequestUser,
  ) {
    const row = await this.findAccessible(id, user, '无权修改其他团队的实验');
    if (dto.name !== undefined) row.name = dto.name;
    if (dto.status !== undefined) {
      row.status = dto.status;
      if (dto.status === 'running' && !row.startedAt) row.startedAt = new Date();
      if (dto.status === 'stopped' && !row.endedAt) row.endedAt = new Date();
    }
    const saved = await this.repo.save(row);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'experiment.update',
      targetType: 'experiment',
      targetId: id,
    });
    return this.toView(saved);
  }

  async remove(id: number, operator?: { userId?: number; userName?: string }, user?: RequestUser) {
    const row = await this.findAccessible(id, user, '无权删除其他团队的实验');
    await this.vRepo.delete({ experimentId: id });
    await this.mRepo.delete({ experimentId: id });
    await this.repo.delete(id);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'experiment.delete',
      targetType: 'experiment',
      targetId: id,
    });
    return { id };
  }

  /**
   * 分配变体：按稳定哈希（experimentKey + entityId）命中某一变体，保证同一实体永远命中同一变体；
   * 按 trafficRatio 近似分流（四舍五入累计桶）。实验非 running 或不存在返回 null。
   */
  async assign(
    experimentKey: string,
    entityId: string,
    teamId?: number,
  ): Promise<{ experimentId: number; variantKey: string; variantName: string; payload: any } | null> {
    const exp = await this.repo.findOne({ where: { key: experimentKey, status: 'running', teamId: teamId ?? null } });
    if (!exp) return null;
    const variants = await this.vRepo.find({ where: { experimentId: exp.id } });
    if (!variants.length) return null;
    const total = variants.reduce((s, v) => s + (v.trafficRatio || 0), 0) || 100;

    let hash = 0;
    const s = `${experimentKey}:${entityId}`;
    for (let i = 0; i < s.length; i += 1) hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
    const bucket = hash % 100;

    let acc = 0;
    for (const v of variants) {
      acc += Math.round(((v.trafficRatio || 0) / total) * 100);
      if (bucket < acc) {
        return { experimentId: exp.id, variantKey: v.key, variantName: v.name, payload: this.parse(v.payload) };
      }
    }
    const last = variants[variants.length - 1];
    return { experimentId: exp.id, variantKey: last.key, variantName: last.name, payload: this.parse(last.payload) };
  }

  /** 上报指标：曝光 / 转化 / 获客线索，按实验 + 变体 + 天累加 */
  async track(
    experimentId: number,
    variantKey: string,
    metric: 'exposure' | 'conversion' | 'lead',
    count = 1,
  ) {
    const date = new Date().toISOString().slice(0, 10);
    let row = await this.mRepo.findOne({ where: { experimentId, variantKey, date } });
    if (!row) {
      row = this.mRepo.create({ experimentId, variantKey, date, exposures: 0, conversions: 0, leadCount: 0 });
    }
    if (metric === 'exposure') row.exposures += count;
    else if (metric === 'conversion') row.conversions += count;
    else if (metric === 'lead') row.leadCount += count;
    await this.mRepo.save(row);
    return this.toMetricView(row);
  }

  async metrics(experimentId: number, user?: RequestUser) {
    await this.findAccessible(experimentId, user);
    const rows = await this.mRepo.find({ where: { experimentId } });
    return rows.map((r) => this.toMetricView(r));
  }

  /** A/B 对比获客：按变体聚合曝光 / 转化 / 线索，计算转化率与线索率，并给出 AI 结论 */
  async acquisitionReport(experimentId: number, user?: RequestUser) {
    await this.findAccessible(experimentId, user);
    const rows = await this.mRepo.find({ where: { experimentId } });
    const byVariant = new Map<string, { exposures: number; conversions: number; leadCount: number }>();
    for (const r of rows) {
      const agg = byVariant.get(r.variantKey) || { exposures: 0, conversions: 0, leadCount: 0 };
      agg.exposures += r.exposures;
      agg.conversions += r.conversions;
      agg.leadCount += r.leadCount;
      byVariant.set(r.variantKey, agg);
    }
    const variants = [...byVariant.entries()].map(([variantKey, a]) => ({
      variantKey,
      exposures: a.exposures,
      conversions: a.conversions,
      leadCount: a.leadCount,
      cvr: a.exposures ? Number(((a.conversions / a.exposures) * 100).toFixed(2)) : 0,
      leadRate: a.exposures ? Number(((a.leadCount / a.exposures) * 100).toFixed(2)) : 0,
    }));
    const aiInsight = await this.aiAcquisitionInsight(variants).catch(() => null);
    return { variants, aiInsight };
  }

  /** AI 解读 A/B 获客实验：指出最优变体、原因与下一步建议 */
  private async aiAcquisitionInsight(
    variants: { variantKey: string; exposures: number; conversions: number; leadCount: number; cvr: number; leadRate: number }[],
  ): Promise<string | null> {
    if (!variants.length) return null;
    try {
      const prompt = [
        '你是增长实验分析师。基于各变体的曝光/转化/获客数据，给出结论与建议。',
        '数据: ' + JSON.stringify(variants),
        '只输出一段中文结论（含最优变体、原因、下一步建议，150 字内）。',
      ].join('\n');
      const res = await this.ai.invoke({ prompt, params: { temperature: 0.3, maxTokens: 240 } });
      return res.content?.trim() || null;
    } catch {
      return null;
    }
  }

  private parse(raw?: string): any {
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  }

  private toMetricView(r: ExperimentMetric) {
    return {
      id: r.id,
      experimentId: r.experimentId,
      variantKey: r.variantKey,
      date: r.date,
      exposures: r.exposures,
      conversions: r.conversions,
      leadCount: r.leadCount,
      cvr: r.exposures ? Number(((r.conversions / r.exposures) * 100).toFixed(2)) : 0,
      leadRate: r.exposures ? Number(((r.leadCount / r.exposures) * 100).toFixed(2)) : 0,
    };
  }

  private async toView(e: Experiment) {
    const variants = await this.vRepo.find({ where: { experimentId: e.id } });
    return {
      id: e.id,
      teamId: e.teamId,
      key: e.key,
      name: e.name,
      status: e.status,
      startedAt: e.startedAt,
      endedAt: e.endedAt,
      createdBy: e.createdBy,
      createdAt: e.createdAt,
      updatedAt: e.updatedAt,
      variants: variants.map((v) => ({
        id: v.id,
        key: v.key,
        name: v.name,
        trafficRatio: v.trafficRatio,
        payload: this.parse(v.payload),
      })),
    };
  }
}
