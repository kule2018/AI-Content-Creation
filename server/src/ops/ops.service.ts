import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';
import { OpsTask } from './entities/ops-task.entity';
import { AiBreakdownDto, CreateOpsTaskDto, UpdateOpsTaskDto } from './dto/ops-task.dto';
import { AiService } from '../ai/ai.service';
import { AuditService } from '../common/audit/audit.service';
import { TeamsService } from '../auth/teams.service';
import { PageQueryDto, toPageResult, toSkipTake } from '../common/pagination';
import { assertTeam, tenantScope } from '../auth/tenant';
import type { RequestUser } from '../auth/jwt.strategy';

type Operator = { userId?: number; userName?: string };

/**
 * 内容生产协作台。
 *
 * 边界：这里只管「人的工单」（指派 / 截止 / 状态），不代替内容、审核、发布各自的状态机；
 * sourceType + sourceId 只是软关联，来源被删除也不影响工单可追溯。
 */
@Injectable()
export class OpsService {
  constructor(
    @InjectRepository(OpsTask) private readonly repo: Repository<OpsTask>,
    private readonly teams: TeamsService,
    private readonly audit: AuditService,
    private readonly ai: AiService,
  ) {}

  async list(
    query: PageQueryDto & {
      status?: string;
      type?: string;
      priority?: string;
      assigneeId?: number;
      overdue?: string;
      teamId?: number;
    },
    _user?: RequestUser,
  ) {
    const tids = await this.scopeIds(query.teamId);
    const qb = this.repo.createQueryBuilder('t');
    if (tids?.length) qb.where('t.teamId IN (:...tids)', { tids });
    if (query.keyword) {
      qb.andWhere(
        new Brackets((w) => {
          w.where('t.title LIKE :kw', { kw: `%${query.keyword}%` }).orWhere('t.description LIKE :kw', {
            kw: `%${query.keyword}%`,
          });
        }),
      );
    }
    if (query.status) qb.andWhere('t.status = :status', { status: query.status });
    if (query.type) qb.andWhere('t.type = :type', { type: query.type });
    if (query.priority) qb.andWhere('t.priority = :priority', { priority: query.priority });
    if (query.assigneeId) qb.andWhere('t.assigneeId = :aid', { aid: Number(query.assigneeId) });
    if (query.overdue === 'true') {
      qb.andWhere("t.status <> 'done'")
        .andWhere('t.dueAt IS NOT NULL')
        .andWhere('t.dueAt < :now', { now: new Date() });
    }
    const { skip, take } = toSkipTake(query);
    const [rows, total] = await qb.orderBy('t.id', 'DESC').skip(skip).take(take).getManyAndCount();
    return toPageResult(rows.map((r) => this.toView(r)), total, query);
  }

  /** 看板首屏统计：按状态 / 逾期 / 本周到期 / 负责人分布 */
  async stats(teamId?: number, _user?: RequestUser) {
    const tids = await this.scopeIds(teamId);
    const base = () => {
      const qb = this.repo.createQueryBuilder('t');
      if (tids?.length) qb.where('t.teamId IN (:...tids)', { tids });
      return qb;
    };
    const rows = await base()
      .select('t.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .groupBy('t.status')
      .getRawMany();
    const byStatus: Record<string, number> = { todo: 0, doing: 0, review: 0, done: 0 };
    for (const r of rows) byStatus[String(r.status)] = Number(r.count);

    const now = new Date();
    const week = new Date(now.getTime() + 7 * 86_400_000);
    const overdue = await base()
      .andWhere("t.status <> 'done'")
      .andWhere('t.dueAt IS NOT NULL')
      .andWhere('t.dueAt < :now', { now })
      .getCount();
    const dueSoon = await base()
      .andWhere("t.status <> 'done'")
      .andWhere('t.dueAt IS NOT NULL')
      .andWhere('t.dueAt >= :now', { now })
      .andWhere('t.dueAt <= :week', { week })
      .getCount();
    const assignRows = await base()
      .select('t.assigneeId', 'assigneeId')
      .addSelect('t.assigneeName', 'assigneeName')
      .addSelect('COUNT(*)', 'count')
      .andWhere("t.status <> 'done'")
      .groupBy('t.assigneeId')
      .addGroupBy('t.assigneeName')
      .getRawMany();

    return {
      total: Object.values(byStatus).reduce((s, n) => s + n, 0),
      byStatus,
      overdue,
      dueSoon,
      byAssignee: assignRows.map((r) => ({
        assigneeId: r.assigneeId == null ? null : Number(r.assigneeId),
        name: r.assigneeName || (r.assigneeId == null ? '未指派' : `用户 #${r.assigneeId}`),
        count: Number(r.count),
      })),
    };
  }

  async create(dto: CreateOpsTaskDto, operator?: Operator, user?: RequestUser) {
    const teamId = tenantScope(user, dto.teamId) ?? null;
    await assertTeam(user, teamId, this.teams, '无权为其他团队创建协作任务');
    const row = await this.persist({ ...dto, teamId }, operator);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'ops.task.create',
      targetType: 'ops_task',
      targetId: row.id,
      detail: { title: row.title, type: row.type, status: row.status, sourceType: row.sourceType },
    });
    return this.toView(row);
  }

  async update(id: number, dto: UpdateOpsTaskDto, operator?: Operator, user?: RequestUser) {
    const row = await this.load(id, user);
    if (dto.title !== undefined) row.title = String(dto.title || '').trim().slice(0, 200) || row.title;
    if (dto.description !== undefined) row.description = dto.description;
    if (dto.type !== undefined) row.type = dto.type;
    if (dto.priority !== undefined) row.priority = dto.priority;
    if (dto.assigneeId !== undefined) row.assigneeId = dto.assigneeId;
    if (dto.assigneeName !== undefined) row.assigneeName = dto.assigneeName;
    if (dto.dueAt !== undefined) {
      if (!dto.dueAt) row.dueAt = null;
      else {
        const d = new Date(dto.dueAt);
        if (Number.isNaN(d.getTime())) throw new BadRequestException('截止时间格式不正确');
        row.dueAt = d;
      }
    }
    if (dto.status !== undefined) {
      row.status = dto.status;
      row.completedAt = dto.status === 'done' ? row.completedAt || new Date() : null;
    }
    const saved = await this.repo.save(row);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'ops.task.update',
      targetType: 'ops_task',
      targetId: id,
      detail: { status: saved.status, assigneeId: saved.assigneeId, dueAt: saved.dueAt },
    });
    return this.toView(saved);
  }

  /** 批量流转：逐条校验团队归属，单条失败不影响其余 */
  async batchStatus(ids: number[], status: string, operator?: Operator, user?: RequestUser) {
    const unique = [...new Set((ids || []).map(Number).filter((n) => Number.isFinite(n)))];
    const updated: number[] = [];
    const skipped: { id: number; reason: string }[] = [];
    for (const id of unique) {
      try {
        const row = await this.load(id, user);
        row.status = status;
        row.completedAt = status === 'done' ? row.completedAt || new Date() : null;
        await this.repo.save(row);
        updated.push(id);
      } catch (err: any) {
        skipped.push({ id, reason: err?.message || '更新失败' });
      }
    }
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'ops.task.batch_status',
      targetType: 'ops_task',
      targetId: null,
      detail: { status, updated: updated.length, skipped: skipped.length },
    });
    return { status, updated, skipped };
  }

  async remove(id: number, operator?: Operator, user?: RequestUser) {
    const row = await this.load(id, user);
    await this.repo.remove(row);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'ops.task.delete',
      targetType: 'ops_task',
      targetId: id,
      detail: { title: row.title, status: row.status },
    });
    return { id };
  }

  /**
   * AI 一键拆解：把一句运营目标变成多条可执行的生产任务。
   * 模型不可用或输出不合法时直接报错，不生成占位任务；逐条校验，单条失败不影响其余。
   */
  async aiBreakdown(dto: AiBreakdownDto, operator?: Operator, user?: RequestUser) {
    const goal = String(dto.goal || '').trim();
    if (!goal) throw new BadRequestException('请填写运营目标');
    const teamId = tenantScope(user, dto.teamId) ?? null;
    await assertTeam(user, teamId, this.teams, '无权为其他团队创建协作任务');
    const limit = Math.min(8, Math.max(1, Number(dto.limit) || 5));
    const dueAt = dto.dueAt ? new Date(dto.dueAt) : null;
    if (dto.dueAt && Number.isNaN(dueAt!.getTime())) throw new BadRequestException('截止时间格式不正确');

    const prompt = [
      '你是内容生产项目经理，请把下面的运营目标拆成一条条可由单人执行、可验收的生产任务。',
      '',
      `运营目标：${goal}`,
      `目标平台：${dto.platform || '不限'}`,
      `任务数量：${limit} 条（不要更多）`,
      '',
      '输出要求（严格遵守）：',
      '1. 只输出一个 JSON 对象，不要用 Markdown 代码块，不要解释性文字；',
      '2. 格式：{"tasks":[{"title":"...","type":"...","priority":"...","description":"..."}]}；',
      '3. type 只能取 topic / content / review / publish / custom；priority 只能取 low / medium / high；',
      '4. title 不超过 40 字且是明确的动作，description 写清交付物与验收标准，不超过 120 字；',
      '5. 覆盖选题、创作、审核、发布、复盘中必要的环节，不要编造数据、指标或外部承诺。',
    ].join('\n');

    const result = await this.ai.invoke(
      { modelId: dto.modelId, modelKey: dto.modelKey, prompt, params: { temperature: 0.6 } },
      {
        teamId: teamId ?? undefined,
        scene: 'ops_breakdown',
        userId: operator?.userId,
        userName: operator?.userName,
      },
    );
    const parsed = this.parseJsonLoose(result.content);
    const raw = Array.isArray(parsed?.tasks) ? parsed.tasks : [];
    if (!raw.length) throw new BadRequestException('模型未返回可执行的任务，请更换模型或改写目标');

    const created: any[] = [];
    const failures: { title: string; reason: string }[] = [];
    for (const t of raw.slice(0, limit)) {
      const title = String(t?.title || '').trim().slice(0, 200);
      if (!title) {
        failures.push({ title: '(空标题)', reason: '模型返回的任务缺少标题' });
        continue;
      }
      try {
        const row = await this.persist(
          {
            teamId,
            title,
            description: String(t?.description || '').slice(0, 500),
            type: ['topic', 'content', 'review', 'publish', 'custom'].includes(t?.type) ? t.type : 'custom',
            priority: ['low', 'medium', 'high'].includes(t?.priority) ? t.priority : 'medium',
            status: 'todo',
            dueAt: dueAt ? dueAt.toISOString() : undefined,
            sourceType: 'goal',
            sourceTitle: goal.slice(0, 200),
          },
          operator,
        );
        created.push(this.toView(row));
      } catch (err: any) {
        failures.push({ title, reason: err?.message || '创建失败' });
      }
    }
    if (!created.length) throw new BadRequestException(`AI 拆解结果全部无效：${failures[0]?.reason || '未知原因'}`);

    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'ops.task.ai_breakdown',
      targetType: 'ops_task',
      targetId: null,
      detail: { goal, model: result.model, created: created.length, failures: failures.length },
    });
    return { goal, model: result.model, latencyMs: result.latencyMs, created, failures };
  }

  private async persist(dto: any, operator?: Operator): Promise<OpsTask> {
    const title = String(dto.title || '').trim().slice(0, 200);
    if (!title) throw new BadRequestException('任务标题不能为空');
    let dueAt: Date | null = null;
    if (dto.dueAt) {
      const d = new Date(dto.dueAt);
      if (Number.isNaN(d.getTime())) throw new BadRequestException('截止时间格式不正确');
      dueAt = d;
    }
    const status = dto.status || 'todo';
    return this.repo.save(
      this.repo.create({
        teamId: dto.teamId ?? null,
        title,
        description: dto.description ?? null,
        type: dto.type || 'custom',
        status,
        priority: dto.priority || 'medium',
        assigneeId: dto.assigneeId ?? null,
        assigneeName: dto.assigneeName ?? null,
        dueAt,
        sourceType: dto.sourceType ?? null,
        sourceId: dto.sourceId ?? null,
        sourceTitle: dto.sourceTitle ? String(dto.sourceTitle).slice(0, 200) : null,
        createdBy: operator?.userName ?? null,
        completedAt: status === 'done' ? new Date() : null,
      }),
    );
  }

  private async load(id: number, user?: RequestUser): Promise<OpsTask> {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('协作任务不存在');
    await assertTeam(user, row.teamId, this.teams, '无权操作其他团队的协作任务');
    return row;
  }

  private async scopeIds(teamId?: number): Promise<number[] | null> {
    if (!teamId) return null;
    return this.teams.scopeIds(Number(teamId));
  }

  private toView(r: OpsTask) {
    return {
      id: r.id,
      teamId: r.teamId,
      title: r.title,
      description: r.description,
      type: r.type,
      status: r.status,
      priority: r.priority,
      assigneeId: r.assigneeId,
      assigneeName: r.assigneeName,
      dueAt: r.dueAt,
      sourceType: r.sourceType,
      sourceId: r.sourceId,
      sourceTitle: r.sourceTitle,
      createdBy: r.createdBy,
      completedAt: r.completedAt,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      overdue: !!r.dueAt && r.status !== 'done' && new Date(r.dueAt).getTime() < Date.now(),
    };
  }

  /** 模型输出容错：兼容 ```json 代码块与前后解释性文字 */
  private parseJsonLoose(text: string): any | null {
    const raw = String(text || '').trim();
    if (!raw) return null;
    const candidates = [raw];
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced?.[1]) candidates.push(fenced[1].trim());
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start >= 0 && end > start) candidates.push(raw.slice(start, end + 1));
    for (const c of candidates) {
      try {
        const parsed = JSON.parse(c);
        if (parsed && typeof parsed === 'object') return parsed;
      } catch {
        /* 尝试下一种候选 */
      }
    }
    return null;
  }
}
