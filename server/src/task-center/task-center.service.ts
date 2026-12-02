import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, SelectQueryBuilder } from 'typeorm';
import { PublishTask } from '../publish/entities/publish-task.entity';
import { Content } from '../content/entities/content.entity';
import { TeamsService } from '../auth/teams.service';
import type { RequestUser } from '../auth/jwt.strategy';

export interface TaskCenterItem {
  /** 来源：publish（发布任务）/ content（内容审核） */
  kind: 'publish' | 'content';
  id: number;
  title: string;
  platform?: string | null;
  accountId?: number | null;
  status: string;
  errorCode?: string | null;
  errorMessage?: string | null;
  /** 事件时间（发布任务取排期 / 更新时间，内容取更新时间） */
  at: string;
}

export interface TaskCenterGroup {
  key: 'publishing' | 'review' | 'failed';
  title: string;
  color: string;
  path: string;
  total: number;
  items: TaskCenterItem[];
}

/**
 * 任务中心聚合接口。
 *
 * 顶栏「任务中心」抽屉原本是写死的演示数据，这里改成一次请求返回三组真实任务：
 *  - 发布中：scheduled / queued / active 的发布任务；
 *  - 待审核：reviewStatus=pending 的内容（AI 初稿需人工修改后提交）；
 *  - 失败待处理：failed / manual 的发布任务。
 * 全部按当前登录用户的团队范围收敛（父团队可见子孙团队）。
 */
@Injectable()
export class TaskCenterService {
  constructor(
    @InjectRepository(PublishTask) private readonly tasks: Repository<PublishTask>,
    @InjectRepository(Content) private readonly contents: Repository<Content>,
    private readonly teams: TeamsService,
  ) {}

  async summary(user?: RequestUser, limit = 5) {
    const scope = await this.teamScope(user);
    const cap = Math.min(Math.max(Number(limit) || 5, 1), 20);

    const [publishing, review, failed] = await Promise.all([
      this.page(
        this.taskQuery(['scheduled', 'queued', 'active'], scope),
        // 排期任务按时间正序，最先要发的排在最前
        't.scheduledAt',
        'ASC',
        cap,
      ),
      this.page(this.contentQuery(scope), 'c.updatedAt', 'DESC', cap),
      this.page(this.taskQuery(['failed', 'manual'], scope), 't.updatedAt', 'DESC', cap),
    ]);

    const groups: TaskCenterGroup[] = [
      {
        key: 'publishing',
        title: '发布中',
        color: 'brand',
        path: '/publish/tasks',
        total: publishing.total,
        items: publishing.rows.map((r) => this.fromTask(r)),
      },
      {
        key: 'review',
        title: '待审核',
        color: 'warning',
        path: '/create/review',
        total: review.total,
        items: review.rows.map((r) => this.fromContent(r)),
      },
      {
        key: 'failed',
        title: '失败待处理',
        color: 'danger',
        path: '/publish/retry',
        total: failed.total,
        items: failed.rows.map((r) => this.fromTask(r)),
      },
    ].filter((g) => g.total > 0) as TaskCenterGroup[];

    return {
      groups,
      counts: {
        publishing: publishing.total,
        review: review.total,
        failed: failed.total,
        total: publishing.total + review.total + failed.total,
      },
      updatedAt: new Date().toISOString(),
    };
  }

  /* ==================== 内部 ==================== */

  /** 团队范围：管理员/无团队不限，普通用户限本团队及子孙团队 */
  private async teamScope(user?: RequestUser): Promise<number[] | null> {
    if (!user?.teamId || user.role === 'admin') return null;
    return this.teams.scopeIds(Number(user.teamId));
  }

  private taskQuery(statuses: string[], scope: number[] | null): SelectQueryBuilder<PublishTask> {
    const qb = this.tasks.createQueryBuilder('t').where('t.status IN (:...statuses)', { statuses });
    if (scope?.length) qb.andWhere('t.teamId IN (:...scope)', { scope });
    return qb;
  }

  private contentQuery(scope: number[] | null): SelectQueryBuilder<Content> {
    const qb = this.contents.createQueryBuilder('c').where('c.reviewStatus = :rs', { rs: 'pending' });
    if (scope?.length) qb.andWhere('c.teamId IN (:...scope)', { scope });
    return qb;
  }

  private async page<T>(
    qb: SelectQueryBuilder<T>,
    orderBy: string,
    order: 'ASC' | 'DESC',
    limit: number,
  ): Promise<{ rows: T[]; total: number }> {
    const [rows, total] = await qb.orderBy(orderBy, order).take(limit).getManyAndCount();
    return { rows, total };
  }

  private fromTask(t: PublishTask): TaskCenterItem {
    return {
      kind: 'publish',
      id: t.id,
      title: t.title || `发布任务 #${t.id}`,
      platform: t.platform,
      accountId: t.accountId,
      status: t.status,
      errorCode: t.errorCode,
      errorMessage: t.errorMessage,
      at: new Date(t.scheduledAt || t.updatedAt || t.createdAt).toISOString(),
    };
  }

  private fromContent(c: Content): TaskCenterItem {
    return {
      kind: 'content',
      id: c.id,
      title: c.title || `内容 #${c.id}`,
      platform: null,
      accountId: null,
      status: c.reviewStatus,
      errorCode: null,
      errorMessage: c.reviewNote || null,
      at: new Date(c.updatedAt || c.createdAt).toISOString(),
    };
  }
}
