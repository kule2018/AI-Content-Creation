import { ForbiddenException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, IsNull, MoreThan, Repository, SelectQueryBuilder } from 'typeorm';
import { Notification } from './entities/notification.entity';
import { NotificationPreference } from './entities/notification-preference.entity';
import { CreateNotificationDto, NotificationQueryDto } from './dto/notification.dto';
import { toPageResult, toSkipTake } from '../common/pagination';
import { EventsService } from '../gateway/events.service';
import { TeamsService } from '../auth/teams.service';
import { assertTeam } from '../auth/tenant';
import type { RequestUser } from '../auth/jwt.strategy';

/** 去重窗口：同 dedupeKey 在 10 分钟内只落一条，避免告警风暴 */
const DEDUPE_WINDOW_MS = 10 * 60 * 1000;

/** 首次启动的示例通知：让空库也能看到通知中心的效果 */
const SEED_ROWS: Partial<Notification>[] = [
  {
    level: 'warning',
    category: 'account',
    title: '账号登录态即将过期',
    text: '账号 @数码评测君 登录态将在 2 天后过期，请及时轮换凭证',
    linkPath: '/accounts/credentials',
    source: 'account.expire',
  },
  {
    level: 'danger',
    category: 'publish',
    title: '平台限流触发',
    text: '抖音平台近 1 小时限流触发 3 次，已自动降速排队（限流不判失败）',
    linkPath: '/publish/ratelimit',
    source: 'publish.ratelimit',
  },
  {
    level: 'danger',
    category: 'compliance',
    title: '评论命中熔断规则',
    text: '评论「退款」类命中高风险词，已熔断并转入人工处理队列',
    linkPath: '/engagement/comments',
    source: 'engagement.risk',
  },
  {
    level: 'info',
    category: 'system',
    title: '平台规则更新',
    text: '小红书更新了商业推广内容标注要求，请在合规中心查看后再排期',
    linkPath: '/compliance/words',
    source: 'compliance.rule',
  },
];

/**
 * 通知中心服务。
 *
 * 单一口径：所有告警都走 `push()` —— 先落库（保证刷新 / 换端后仍在），
 * 再交给 EventsService 推 WebSocket（保证在线端即时收到）。
 * 业务模块不再直接调用 EventsService.notify，避免「推了但没留痕」。
 */
@Injectable()
export class NotificationsService implements OnModuleInit {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectRepository(Notification) private readonly repo: Repository<Notification>,
    @InjectRepository(NotificationPreference) private readonly prefs: Repository<NotificationPreference>,
    private readonly events: EventsService,
    private readonly teams: TeamsService,
  ) {}

  /** 空库时播种示例通知；数据库未就绪只记录告警，不阻塞启动 */
  async onModuleInit(): Promise<void> {
    // 生产环境绝不写入示例告警：会污染真实通知中心，让运维误判
    if ((process.env.NODE_ENV || '') === 'production') return;
    try {
      const total = await this.repo.count();
      if (total > 0) return;
      await this.repo.save(SEED_ROWS.map((row) => this.repo.create(row)));
      this.logger.log(`已播种 ${SEED_ROWS.length} 条示例通知`);
    } catch (err: any) {
      this.logger.warn(`通知播种跳过：${err?.message || err}`);
    }
  }

  /* ==================== 读写 ==================== */

  async list(query: NotificationQueryDto, userId?: number) {
    const qb = this.repo.createQueryBuilder('n');
    await this.applyScope(qb, query.teamId, userId);
    if (query.level) qb.andWhere('n.level = :level', { level: query.level });
    if (query.category) qb.andWhere('n.category = :category', { category: query.category });
    if (query.status === 'unread') qb.andWhere('n.read = :read', { read: false });
    if (query.status === 'read') qb.andWhere('n.read = :read', { read: true });
    if (query.keyword) {
      qb.andWhere(
        new Brackets((w) => {
          w.where('n.title LIKE :kw', { kw: `%${query.keyword}%` }).orWhere('n.text LIKE :kw', {
            kw: `%${query.keyword}%`,
          });
        }),
      );
    }
    const { skip, take } = toSkipTake(query);
    const [rows, total] = await qb.orderBy('n.createdAt', 'DESC').addOrderBy('n.id', 'DESC').skip(skip).take(take).getManyAndCount();
    return toPageResult(rows, total, query);
  }

  /** 未读数（顶栏角标） */
  async unreadCount(teamId?: number, userId?: number): Promise<{ count: number }> {
    const qb = this.repo.createQueryBuilder('n');
    await this.applyScope(qb, teamId, userId);
    qb.andWhere('n.read = :read', { read: false });
    return { count: await qb.getCount() };
  }

  /** 通知概览：总数 / 未读 / 按级别与分类分布（SQL 聚合，不加载全表） */
  async stats(teamId?: number, userId?: number) {
    const qb = this.repo.createQueryBuilder('n');
    await this.applyScope(qb, teamId, userId);

    const total = await qb.clone().getCount();
    const unread = await qb.clone().andWhere('n.read = :read', { read: false }).getCount();
    const levelRows = await qb
      .clone()
      .select('n.level', 'level')
      .addSelect('COUNT(*)', 'c')
      .groupBy('n.level')
      .getRawMany();
    const categoryRows = await qb
      .clone()
      .select('n.category', 'category')
      .addSelect('COUNT(*)', 'c')
      .groupBy('n.category')
      .getRawMany();

    const byLevel: Record<string, number> = { info: 0, success: 0, warning: 0, danger: 0 };
    for (const r of levelRows) byLevel[r.level] = Number(r.c) || 0;
    const byCategory: Record<string, number> = {};
    for (const r of categoryRows) byCategory[r.category] = Number(r.c) || 0;

    return { total, unread, byLevel, byCategory };
  }

  /**
   * 落库 + 实时推送（业务侧唯一入口）。
   * 全流程兜底：通知属于旁路能力，任何异常都只记日志，绝不冒泡影响发布 / 互动主流程。
   */
  /** 取用户通知偏好（缺省分类默认开启） */
  async getPreferences(userId: number): Promise<Record<string, boolean>> {
    const rows = await this.prefs.find({ where: { userId } });
    const map: Record<string, boolean> = {};
    for (const r of rows) map[r.category] = r.enabled !== false;
    return map;
  }

  /** 设置用户通知偏好（upsert） */
  async setPreferences(
    userId: number,
    items: { category: string; enabled: boolean }[],
  ): Promise<Record<string, boolean>> {
    for (const it of items || []) {
      if (!it?.category) continue;
      const row = await this.prefs.findOne({ where: { userId, category: it.category } });
      if (row) {
        row.enabled = it.enabled !== false;
        await this.prefs.save(row);
      } else {
        await this.prefs.save(
          this.prefs.create({ userId, category: it.category, enabled: it.enabled !== false }),
        );
      }
    }
    return this.getPreferences(userId);
  }

  async push(dto: CreateNotificationDto): Promise<Notification | null> {
    try {
      // 偏好过滤：定向通知（有 userId）且用户关闭该分类 → 跳过，不打扰用户
      if (dto.userId) {
        const pref = await this.prefs.findOne({
          where: { userId: dto.userId, category: dto.category || 'system' },
        });
        if (pref && pref.enabled === false) {
          this.logger.log(`通知被用户偏好屏蔽：${dto.userId}/${dto.category || 'system'}`);
          return null;
        }
      }
      const dedupeKey = dto.dedupeKey?.trim();
      if (dedupeKey) {
        // 去重必须按「团队 + 用户 + key」隔离：否则 A 团队的告警会把 B 团队同 key 的告警吞掉。
        // 窗口内只保留一条（与实体注释一致），不因已读而重新刷屏。
        const recent = await this.repo.findOne({
          where: {
            dedupeKey,
            teamId: dto.teamId ?? IsNull(),
            userId: dto.userId ?? IsNull(),
            createdAt: MoreThan(new Date(Date.now() - DEDUPE_WINDOW_MS)),
          },
          order: { id: 'DESC' },
        });
        if (recent) {
          this.notifyRealtime(recent);
          return recent;
        }
      }

      const saved = await this.repo.save(
        this.repo.create({
          teamId: dto.teamId ?? null,
          userId: dto.userId ?? null,
          level: dto.level || 'info',
          category: dto.category || 'system',
          title: dto.title,
          text: dto.text,
          linkPath: dto.linkPath ?? null,
          source: dto.source ?? null,
          dedupeKey: dedupeKey ?? null,
          read: false,
        }),
      );
      this.notifyRealtime(saved);
      return saved;
    } catch (err: any) {
      this.logger.warn(`通知落库失败：${err?.message || err}`);
      return null;
    }
  }

  async markRead(id: number, user?: RequestUser): Promise<Notification> {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('通知不存在');
    // IDOR 防护：不能靠猜 ID 操作别家团队 / 他人的定向通知
    await assertTeam(user, row.teamId, this.teams, '无权操作其他团队的通知');
    this.assertRecipient(row, user);
    if (!row.read) {
      row.read = true;
      row.readAt = new Date();
      await this.repo.save(row);
    }
    return row;
  }

  /** 全部已读（按团队范围），返回本次影响条数 */
  async markAllRead(teamId?: number, userId?: number): Promise<{ affected: number }> {
    const qb = this.repo.createQueryBuilder().update(Notification).set({ read: true, readAt: new Date() });
    if (teamId) {
      const tids = await this.teams.scopeIds(Number(teamId));
      qb.where(new Brackets((w) => w.where('teamId IS NULL').orWhere('teamId IN (:...tids)', { tids })));
    }
    // 只标记「广播 + 我本人」的通知，不能替别人把定向通知标已读
    if (userId) {
      qb.andWhere(new Brackets((w) => w.where('userId IS NULL').orWhere('userId = :uid', { uid: userId })));
    }
    qb.andWhere('read = :read', { read: false });
    const result = await qb.execute();
    return { affected: result.affected || 0 };
  }

  async remove(id: number, user?: RequestUser): Promise<{ id: number }> {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('通知不存在');
    await assertTeam(user, row.teamId, this.teams, '无权操作其他团队的通知');
    this.assertRecipient(row, user);
    await this.repo.delete(id);
    return { id };
  }

  /** 定向通知（userId 非空）只有接收者本人能操作 */
  private assertRecipient(row: Notification, user?: RequestUser): void {
    if (row.userId && user?.userId && Number(row.userId) !== Number(user.userId)) {
      throw new ForbiddenException('无权操作他人的定向通知');
    }
  }

  /** 清空已读（按团队范围） */
  async clearRead(teamId?: number, userId?: number): Promise<{ affected: number }> {
    const qb = this.repo.createQueryBuilder().delete().from(Notification);
    if (teamId) {
      const tids = await this.teams.scopeIds(Number(teamId));
      qb.where(new Brackets((w) => w.where('teamId IS NULL').orWhere('teamId IN (:...tids)', { tids })));
    }
    if (userId) {
      qb.andWhere(new Brackets((w) => w.where('userId IS NULL').orWhere('userId = :uid', { uid: userId })));
    }
    qb.andWhere('read = :read', { read: true });
    const result = await qb.execute();
    return { affected: result.affected || 0 };
  }

  /* ==================== 内部 ==================== */

  /**
   * 团队范围：指定团队时可见「自身 + 子孙团队 + 全局通知」，
   * 与账号 / 发布等模块的 scopeIds 规则保持一致。
   */
  private async applyScope(
    qb: SelectQueryBuilder<Notification>,
    teamId?: number,
    userId?: number,
  ): Promise<void> {
    if (teamId) {
      const tids = await this.teams.scopeIds(Number(teamId));
      qb.andWhere(new Brackets((w) => w.where('n.teamId IS NULL').orWhere('n.teamId IN (:...tids)', { tids })));
    }
    // 定向通知只对接收者可见；userId 为空的是团队 / 全局广播
    if (userId) {
      qb.andWhere(new Brackets((w) => w.where('n.userId IS NULL').orWhere('n.userId = :uid', { uid: userId })));
    }
  }

  /** 实时通道只认 info / warning / danger 三档，success 归入 info */
  private notifyRealtime(row: Notification): void {
    this.events.notify({
      level: row.level === 'danger' ? 'danger' : row.level === 'warning' ? 'warning' : 'info',
      text: row.text,
      teamId: row.teamId,
      at: new Date().toISOString(),
    });
  }
}
