import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';
import { AuditLog } from './audit-log.entity';
import { PageQueryDto, toPageResult, toSkipTake } from '../pagination';

/** 写审计日志的入参 */
export interface AuditEntry {
  userId?: number;
  userName?: string;
  accountId?: number;
  action: string;
  targetType?: string;
  targetId?: string | number;
  detail?: Record<string, any>;
  ip?: string;
}

/**
 * 审计服务：只提供「写入」与「只读检索」两类能力，
 * 不提供 update / delete，从代码层面保证日志不可篡改（仅追加）。
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(@InjectRepository(AuditLog) private readonly repo: Repository<AuditLog>) {}

  /**
   * 记录一条审计日志。
   * 审计是旁路能力：写失败只记 error，绝不影响业务请求。
   */
  async record(entry: AuditEntry): Promise<void> {
    try {
      const row = this.repo.create({
        userId: entry.userId ?? null,
        userName: entry.userName ?? null,
        accountId: entry.accountId ?? null,
        action: entry.action,
        targetType: entry.targetType ?? null,
        targetId: entry.targetId !== undefined && entry.targetId !== null ? String(entry.targetId) : null,
        detail: entry.detail ? JSON.stringify(entry.detail) : null,
        ip: entry.ip ?? null,
      });
      await this.repo.save(row);
    } catch (err) {
      this.logger.error(`审计日志写入失败: ${(err as Error).message}`);
    }
  }

  /** 检索（分页 + 条件） */
  async list(query: PageQueryDto & { userId?: number; action?: string; targetType?: string }) {
    const qb = this.repo.createQueryBuilder('a');
    if (query.userId) qb.andWhere('a.userId = :uid', { uid: query.userId });
    if (query.action) qb.andWhere('a.action = :act', { act: query.action });
    if (query.targetType) qb.andWhere('a.targetType = :tt', { tt: query.targetType });
    if (query.keyword) {
      qb.andWhere(
        new Brackets((w) => {
          w.where('a.action LIKE :kw', { kw: `%${query.keyword}%` })
            .orWhere('a.userName LIKE :kw', { kw: `%${query.keyword}%` })
            .orWhere('a.targetType LIKE :kw', { kw: `%${query.keyword}%` });
        }),
      );
    }
    const { skip, take } = toSkipTake(query);
    const [rows, total] = await qb.orderBy('a.id', 'DESC').skip(skip).take(take).getManyAndCount();
    return toPageResult(rows.map((r) => this.toView(r)), total, query);
  }

  /**
   * 导出（CSV / JSON）：与 list 同样的检索条件，但导出全部匹配行（不分页），
   * 供合规留档与离线复盘。日志仅追加，导出不影响源数据。
   */
  async exportAudit(
    format: 'csv' | 'json',
    query: { userId?: number; action?: string; targetType?: string; keyword?: string },
  ): Promise<string> {
    const qb = this.repo.createQueryBuilder('a');
    if (query.userId) qb.andWhere('a.userId = :uid', { uid: query.userId });
    if (query.action) qb.andWhere('a.action = :act', { act: query.action });
    if (query.targetType) qb.andWhere('a.targetType = :tt', { tt: query.targetType });
    if (query.keyword) {
      qb.andWhere(
        new Brackets((w) => {
          w.where('a.action LIKE :kw', { kw: `%${query.keyword}%` })
            .orWhere('a.userName LIKE :kw', { kw: `%${query.keyword}%` })
            .orWhere('a.targetType LIKE :kw', { kw: `%${query.keyword}%` });
        }),
      );
    }
    const rows = await qb.orderBy('a.id', 'DESC').getMany();
    const views = rows.map((r) => this.toView(r));

    if (format === 'json') {
      return JSON.stringify({ total: views.length, items: views }, null, 2);
    }

    const headers = ['id', 'action', 'userName', 'targetType', 'targetId', 'ip', 'createdAt', 'detail'];
    const esc = (v: any) => {
      const s = v == null ? '' : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [headers.join(',')];
    for (const r of views) lines.push(headers.map((h) => esc((r as any)[h])).join(','));
    lines.push(''); // 末尾换行，规避部分解析器漏读最后一行
    return lines.join('\n');
  }

  private toView(r: AuditLog) {
    let detail: any = null;
    try {
      detail = r.detail ? JSON.parse(r.detail) : null;
    } catch {
      detail = null;
    }
    return {
      id: r.id,
      userId: r.userId,
      userName: r.userName,
      accountId: r.accountId,
      action: r.action,
      targetType: r.targetType,
      targetId: r.targetId,
      detail,
      ip: r.ip,
      createdAt: r.createdAt,
    };
  }
}
