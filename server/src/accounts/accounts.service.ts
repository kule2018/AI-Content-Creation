import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, In, LessThan, Repository } from 'typeorm';
import { Account } from './entities/account.entity';
import { CreateAccountDto, RotateCredentialDto, UpdateAccountDto } from './dto/account.dto';
import { CryptoService } from '../common/crypto.service';
import { AuditService } from '../common/audit/audit.service';
import { PageQueryDto, toPageResult, toSkipTake } from '../common/pagination';
import { NotificationsService } from '../notifications/notifications.service';
import { TeamsService } from '../auth/teams.service';
import { assertTeam } from '../auth/tenant';
import type { RequestUser } from '../auth/jwt.strategy';

/**
 * 矩阵账号服务。
 * 设计要点：
 *  1) 凭证只进不出：明文仅在上行时存在一次，落库加密，列表只回显 hasCredential；
 *  2) 健康分可解释：由发布失败率、限流次数、登录态剩余天数算出，页面可展示扣分原因；
 *  3) 凭证轮换与健康检查都写审计日志，满足「账号维度操作可追溯」。
 */
@Injectable()
export class AccountsService {
  constructor(
    @InjectRepository(Account) private readonly repo: Repository<Account>,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly teams: TeamsService,
  ) {}

  /* ==================== 列表 / 详情 ==================== */

  async list(query: PageQueryDto & { platform?: string; status?: string; teamId?: number }) {
    const qb = this.repo.createQueryBuilder('a');
    if (query.keyword) {
      qb.andWhere(
        new Brackets((w) => {
          w.where('a.accountName LIKE :kw', { kw: `%${query.keyword}%` }).orWhere('a.accountUid LIKE :kw', {
            kw: `%${query.keyword}%`,
          });
        }),
      );
    }
    if (query.platform) qb.andWhere('a.platform = :pf', { pf: query.platform });
    if (query.status) qb.andWhere('a.status = :st', { st: query.status });
    // 多租户：父团队可见自身与全部子孙团队的数据
    if (query.teamId) {
      const tids = await this.teams.scopeIds(Number(query.teamId));
      qb.andWhere('a.teamId IN (:...tids)', { tids });
    }
    const { skip, take } = toSkipTake(query);
    const [rows, total] = await qb.orderBy('a.id', 'DESC').skip(skip).take(take).getManyAndCount();
    return toPageResult(rows.map((r) => this.toView(r)), total, query);
  }

  async detail(id: number, user?: RequestUser) {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('账号不存在');
    // IDOR 防护：不能靠猜 ID 跨团队读取账号
    await assertTeam(user, row.teamId, this.teams, '无权查看其他团队的账号');
    return this.toView(row);
  }

  /**
   * 取解密后的凭证（仅内部使用）。
   * 只给平台发布器调用，不出现在任何对外接口响应里，也不写日志。
   */
  async credentialOf(id: number): Promise<string> {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('账号不存在');
    return row.credentialEncrypted ? this.crypto.decrypt(row.credentialEncrypted) : '';
  }

  /**
   * 定时刷新用：列出 OAuth 授权且登录态将在 before 之前到期的账号。
   * 只返回实体，凭证仍需 credentialOf 解密，避免明文凭证扩散到更多调用点。
   */
  async findExpiringOAuth(before: Date, limit = 50): Promise<Account[]> {
    return this.repo.find({
      where: { authType: 'oauth', status: In(['active', 'expired']), loginExpiresAt: LessThan(before) },
      order: { loginExpiresAt: 'ASC' },
      take: Math.max(1, Math.min(limit, 200)),
    });
  }

  /** 令牌刷新失败：只记原因并重算健康分，不直接改状态（是否过期由 check 按时间判定） */
  async markRefreshFailure(id: number, reason: string): Promise<void> {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) return;
    row.lastError = `令牌自动刷新失败：${String(reason || '').slice(0, 300)}`;
    row.healthScore = this.calcHealth(row);
    await this.repo.save(row);
  }

  /**
   * OAuth 授权成功后写入凭证（仅 OAuthService 调用）。
   * 只在这里把 authType 切到 oauth 并恢复 active，凭证始终加密落库。
   */
  async applyOAuthToken(accountId: number, credential: string, expiresInSec?: number) {
    const row = await this.repo.findOne({ where: { id: accountId } });
    if (!row) throw new NotFoundException('账号不存在');
    row.credentialEncrypted = this.crypto.encrypt(credential);
    row.authType = 'oauth';
    row.status = 'active';
    row.lastError = null;
    row.loginExpiresAt = expiresInSec && expiresInSec > 0 ? new Date(Date.now() + expiresInSec * 1000) : null;
    await this.repo.save(row);
    await this.audit.record({
      accountId,
      action: 'account.oauth_bind',
      targetType: 'account',
      targetId: accountId,
      detail: { expiresInSec: expiresInSec || null, platform: row.platform },
    });
    return this.toView(row);
  }

  /* ==================== 写操作 ==================== */

  async create(dto: CreateAccountDto, operator?: { userId?: number; userName?: string }) {
    const dup = await this.repo.findOne({ where: { platform: dto.platform, accountName: dto.accountName } });
    if (dup) throw new BadRequestException('同平台下已存在同名账号');

    const entity = this.repo.create({
      teamId: dto.teamId ?? null,
      platform: dto.platform,
      accountName: dto.accountName,
      accountUid: dto.accountUid ?? null,
      authType: dto.authType || 'api',
      credentialEncrypted: dto.credential ? this.crypto.encrypt(dto.credential) : null,
      proxyConfig: dto.proxyConfig ? JSON.stringify(dto.proxyConfig) : null,
      fingerprint: dto.fingerprint ? JSON.stringify(dto.fingerprint) : null,
      status: dto.status || 'active',
      healthScore: 100,
      loginExpiresAt: dto.loginExpiresAt ? new Date(dto.loginExpiresAt) : null,
      remark: dto.remark ?? null,
    });
    const saved = await this.repo.save(entity);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      accountId: saved.id,
      action: 'account.create',
      targetType: 'account',
      targetId: saved.id,
      detail: { platform: saved.platform, accountName: saved.accountName },
    });
    return this.toView(saved);
  }

  async update(id: number, dto: UpdateAccountDto, operator?: { userId?: number; userName?: string }, user?: RequestUser) {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('账号不存在');
    // IDOR 防护：改之前先确认这个账号属于自己团队，否则可以改到别人家的矩阵账号
    await assertTeam(user, row.teamId, this.teams, '无权修改其他团队的账号');

    if (dto.platform !== undefined) row.platform = dto.platform;
    if (dto.accountName !== undefined) row.accountName = dto.accountName;
    if (dto.accountUid !== undefined) row.accountUid = dto.accountUid;
    if (dto.authType !== undefined) row.authType = dto.authType;
    if (dto.credential) row.credentialEncrypted = this.crypto.encrypt(dto.credential);
    if (dto.proxyConfig !== undefined) row.proxyConfig = dto.proxyConfig ? JSON.stringify(dto.proxyConfig) : null;
    if (dto.fingerprint !== undefined) row.fingerprint = dto.fingerprint ? JSON.stringify(dto.fingerprint) : null;
    if (dto.status !== undefined) row.status = dto.status;
    if (dto.loginExpiresAt !== undefined) row.loginExpiresAt = dto.loginExpiresAt ? new Date(dto.loginExpiresAt) : null;
    if (dto.teamId !== undefined) row.teamId = dto.teamId;
    if (dto.remark !== undefined) row.remark = dto.remark;

    const saved = await this.repo.save(row);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      accountId: id,
      action: 'account.update',
      targetType: 'account',
      targetId: id,
      detail: { ...dto, credential: undefined, proxyConfig: undefined, fingerprint: undefined },
    });
    return this.toView(saved);
  }

  async remove(id: number, operator?: { userId?: number; userName?: string }, user?: RequestUser) {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('账号不存在');
    await assertTeam(user, row.teamId, this.teams, '无权删除其他团队的账号');
    await this.repo.delete(id);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      accountId: id,
      action: 'account.delete',
      targetType: 'account',
      targetId: id,
      detail: { platform: row.platform, accountName: row.accountName },
    });
    return { id };
  }

  /** 批量删除：逐条走删除逻辑（含租户校验），单条失败不影响其余 */
  async batchRemove(ids: number[], operator?: { userId?: number; userName?: string }, user?: RequestUser) {
    const succeeded: number[] = [];
    const failed: { id: number; reason: string }[] = [];
    for (const id of ids) {
      try {
        await this.remove(id, operator, user);
        succeeded.push(id);
      } catch (e: any) {
        failed.push({ id, reason: e?.message || '删除失败' });
      }
    }
    return { succeeded, failed };
  }

  /* ==================== 凭证轮换 / 健康检查 ==================== */

  /** 凭证轮换：写入新凭证、重置失败与限流计数，并刷新到期时间 */
  async rotate(id: number, dto: RotateCredentialDto, operator?: { userId?: number; userName?: string }) {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('账号不存在');
    if (!dto.credential && !dto.loginExpiresAt) {
      throw new BadRequestException('请提供新凭证或新的到期时间');
    }
    if (dto.credential) row.credentialEncrypted = this.crypto.encrypt(dto.credential);
    if (dto.loginExpiresAt) row.loginExpiresAt = new Date(dto.loginExpiresAt);
    row.publishFailed = 0;
    row.rateLimitCount = 0;
    row.lastError = null;
    if (row.status === 'expired') row.status = 'active';
    const saved = await this.repo.save(row);
    saved.healthScore = this.calcHealth(saved);
    await this.repo.save(saved);

    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      accountId: id,
      action: 'account.rotate',
      targetType: 'account',
      targetId: id,
      detail: { authType: saved.authType },
    });
    return this.toView(saved);
  }

  /**
   * 健康检查：真实环境会调用平台发布器的 healthCheck；
   * 当前实现做本地校验（凭证是否存在、登录态是否过期）并重算健康分，
   * 保证接口语义与后续接入真实平台时一致。
   */
  async check(id: number, operator?: { userId?: number; userName?: string }, user?: RequestUser) {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('账号不存在');
    // 手动巡检要做归属校验；系统定时巡检不传 user，属内部调用
    if (user) await assertTeam(user, row.teamId, this.teams, '无权巡检其他团队的账号');

    const reasons: string[] = [];
    if (!row.credentialEncrypted) reasons.push('未配置凭证');
    if (row.loginExpiresAt) {
      // daysUntil 用 Math.ceil：过期不足 24 小时时结果仍是 0，不能用 days < 0 判断过期
      const leftMs = new Date(row.loginExpiresAt).getTime() - Date.now();
      const days = Math.ceil(leftMs / 86_400_000);
      if (leftMs <= 0) {
        reasons.push('登录态已过期');
        row.status = 'expired';
      } else if (days < 3) {
        reasons.push(`登录态 ${days} 天后到期`);
      }
    }
    if (row.rateLimitCount > 0) reasons.push(`近期触发限流 ${row.rateLimitCount} 次`);
    const total = row.publishSuccess + row.publishFailed;
    if (total > 0 && row.publishFailed / total > 0.3) reasons.push('发布失败率偏高');

    row.healthScore = this.calcHealth(row);
    if (reasons.length === 0) reasons.push('未见异常');
    row.lastError = reasons[0] === '未见异常' ? null : reasons.join('；');
    const saved = await this.repo.save(row);

    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      accountId: id,
      action: 'account.check',
      targetType: 'account',
      targetId: id,
      detail: { healthScore: saved.healthScore, reasons },
    });

    // 登录态过期 / 临期：落一条通知，避免只在下钻看板时才被发现
    if (row.status === 'expired' || reasons.some((r) => r.includes('天后到期'))) {
      void this.notifications.push({
        level: row.status === 'expired' ? 'danger' : 'warning',
        category: 'account',
        title: row.status === 'expired' ? '账号登录态已过期' : '账号登录态即将过期',
        text: `账号 @${saved.accountName}（${saved.platform}）：${row.lastError || '请及时轮换凭证'}`,
        linkPath: '/accounts/credentials',
        source: 'account.expire',
        teamId: saved.teamId ?? undefined,
        dedupeKey: `account.expire:${id}`,
      });
    }

    return { ok: !row.lastError, healthScore: saved.healthScore, reasons };
  }

  /** 健康度看板聚合数据（多租户隔离） */
  async healthOverview(teamId?: number) {
    const qb = this.repo.createQueryBuilder('a');
    if (teamId) {
      const tids = await this.teams.scopeIds(Number(teamId));
      qb.andWhere('a.teamId IN (:...tids)', { tids });
    }
    const rows = await qb.getMany();
    const views = rows.map((r) => this.toView(r));
    const byPlatform: Record<string, number> = {};
    for (const v of views) byPlatform[v.platform] = (byPlatform[v.platform] || 0) + 1;

    const expiringSoon = views.filter((v) => v.loginDaysLeft !== null && v.loginDaysLeft >= 0 && v.loginDaysLeft <= 7);
    const expired = views.filter((v) => v.loginDaysLeft !== null && v.loginDaysLeft < 0);
    const abnormal = views.filter((v) => v.healthScore < 60 || v.status !== 'active');

    return {
      total: views.length,
      active: views.filter((v) => v.status === 'active').length,
      byPlatform,
      expiringSoon: expiringSoon.length,
      expired: expired.length,
      abnormal: abnormal.length,
      avgScore: views.length ? Math.round(views.reduce((n, v) => n + v.healthScore, 0) / views.length) : 100,
      worst: [...views].sort((a, b) => a.healthScore - b.healthScore).slice(0, 5),
    };
  }

  /* ==================== 发布结果回写 ==================== */

  /**
   * 发布结果回写账号统计。
   *
   * 之前成功 / 失败 / 时间从未自增，导致健康分恒为 100、成功率与限流告警整块失效——
   * 「账号健康度」页面看上去一切正常，实际上没有任何数据支撑。
   */
  async markPublishResult(accountId: number, ok: boolean, errorText?: string): Promise<void> {
    const row = await this.repo.findOne({ where: { id: accountId } });
    if (!row) return;
    row.lastPublishAt = new Date();
    if (ok) {
      row.publishSuccess = (row.publishSuccess || 0) + 1;
      row.lastError = null;
    } else {
      row.publishFailed = (row.publishFailed || 0) + 1;
      if (errorText) row.lastError = String(errorText).slice(0, 500);
    }
    row.healthScore = this.calcHealth(row);
    await this.repo.save(row);
  }

  /** 触发平台限流：计数自增并压低健康分，供巡检与限流告警使用 */
  async markRateLimited(accountId: number): Promise<void> {
    const row = await this.repo.findOne({ where: { id: accountId } });
    if (!row) return;
    row.rateLimitCount = (row.rateLimitCount || 0) + 1;
    row.lastError = `触发平台限流（累计 ${row.rateLimitCount} 次）`;
    row.healthScore = this.calcHealth(row);
    await this.repo.save(row);
  }

  /* ==================== 内部 ==================== */

  /**
   * 健康分算法（0~100，可解释）：
   *  - 发布失败率最高扣 50 分
   *  - 每次限流扣 5 分，最多扣 30
   *  - 登录态：已过期直接压到 20 分以下；3 天内到期 -20；7 天内 -10
   */
  calcHealth(row: Account): number {
    let score = 100;
    const total = row.publishSuccess + row.publishFailed;
    if (total > 0) score -= Math.round((row.publishFailed / total) * 50);
    score -= Math.min(30, (row.rateLimitCount || 0) * 5);
    if (row.loginExpiresAt) {
      // 同 check()：ceil 后过期不足一天仍是 0，这里必须用时间戳判定
      const leftMs = new Date(row.loginExpiresAt).getTime() - Date.now();
      const days = Math.ceil(leftMs / 86_400_000);
      if (leftMs <= 0) score = Math.min(score, 20);
      else if (days < 3) score -= 20;
      else if (days < 7) score -= 10;
    }
    if (!row.credentialEncrypted) score -= 20;
    return Math.max(0, Math.min(100, score));
  }

  private daysUntil(date: Date): number {
    const diff = new Date(date).getTime() - Date.now();
    return Math.ceil(diff / 86_400_000);
  }

  private parseJson<T = Record<string, any>>(raw: string): T | null {
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  private toView(r: Account) {
    const loginDaysLeft = r.loginExpiresAt ? this.daysUntil(r.loginExpiresAt) : null;
    const total = r.publishSuccess + r.publishFailed;
    return {
      id: r.id,
      teamId: r.teamId,
      platform: r.platform,
      accountName: r.accountName,
      accountUid: r.accountUid,
      authType: r.authType,
      // 只回显「有没有凭证」，明文与密文都不出库
      hasCredential: !!r.credentialEncrypted,
      proxyConfig: this.parseJson(r.proxyConfig),
      fingerprint: this.parseJson(r.fingerprint),
      status: r.status,
      healthScore: r.healthScore,
      loginExpiresAt: r.loginExpiresAt,
      loginDaysLeft,
      lastPublishAt: r.lastPublishAt,
      publishSuccess: r.publishSuccess,
      publishFailed: r.publishFailed,
      successRate: total > 0 ? Math.round((r.publishSuccess / total) * 100) : null,
      rateLimitCount: r.rateLimitCount,
      lastError: r.lastError,
      remark: r.remark,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };
  }
}
