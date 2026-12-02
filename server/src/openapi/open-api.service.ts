import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { createHash, createHmac, randomBytes } from 'crypto';
import { ApiKey } from './entities/api-key.entity';
import { Webhook } from './entities/webhook.entity';

export interface ApiKeyPayload {
  id: number;
  teamId: number | null;
  scopes: string[];
}

@Injectable()
export class OpenApiService {
  constructor(
    @InjectRepository(ApiKey) private readonly keyRepo: Repository<ApiKey>,
    @InjectRepository(Webhook) private readonly hookRepo: Repository<Webhook>,
  ) {}

  /** 创建密钥：返回一次性明文（apiKey），库内仅存哈希 */
  async createKey(
    dto: { name: string; teamId?: number; scopes?: string[]; expiresAt?: string },
    operator?: { userId?: number; userName?: string },
  ) {
    const raw = randomBytes(24).toString('hex');
    const prefix = `aks_${randomBytes(3).toString('hex')}`;
    const keyHash = createHash('sha256').update(raw).digest('hex');
    const scopes = dto.scopes && dto.scopes.length ? dto.scopes : ['content:read'];
    const saved = await this.keyRepo.save(
      this.keyRepo.create({
        teamId: dto.teamId ?? null,
        name: dto.name,
        prefix,
        keyHash,
        scopes: JSON.stringify(scopes),
        status: 'active',
        createdBy: operator?.userName || null,
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
      }),
    );
    return {
      id: saved.id,
      name: saved.name,
      prefix: saved.prefix,
      apiKey: `${prefix}.${raw}`,
      scopes,
      status: saved.status,
      expiresAt: saved.expiresAt,
      createdAt: saved.createdAt,
    };
  }

  async listKeys(teamId?: number) {
    const qb = this.keyRepo.createQueryBuilder('k');
    if (teamId) qb.andWhere('k.teamId = :tid', { tid: teamId });
    const rows = await qb.orderBy('k.id', 'DESC').getMany();
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      prefix: r.prefix,
      teamId: r.teamId,
      scopes: this.parse(r.scopes),
      status: r.status,
      lastUsedAt: r.lastUsedAt,
      expiresAt: r.expiresAt,
      createdAt: r.createdAt,
    }));
  }

  async revokeKey(id: number, teamId?: number) {
    const row = await this.keyRepo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('密钥不存在');
    if (teamId && row.teamId !== teamId) throw new NotFoundException('密钥不存在');
    row.status = 'revoked';
    await this.keyRepo.save(row);
    return { id, status: 'revoked' };
  }

  async createWebhook(
    dto: { url: string; events?: string[]; teamId?: number },
    operator?: { userId?: number; userName?: string },
  ) {
    const secret = randomBytes(16).toString('hex');
    const events = dto.events && dto.events.length ? dto.events : ['content.created'];
    const saved = await this.hookRepo.save(
      this.hookRepo.create({
        teamId: dto.teamId ?? null,
        url: dto.url,
        events: JSON.stringify(events),
        secret,
        status: 'active',
        createdBy: operator?.userName || null,
      }),
    );
    return this.toHookView(saved);
  }

  async listWebhooks(teamId?: number) {
    const qb = this.hookRepo.createQueryBuilder('w');
    if (teamId) qb.andWhere('w.teamId = :tid', { tid: teamId });
    const rows = await qb.orderBy('w.id', 'DESC').getMany();
    return rows.map((r) => this.toHookView(r));
  }

  async removeWebhook(id: number, teamId?: number) {
    const row = await this.hookRepo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Webhook 不存在');
    if (teamId && row.teamId !== teamId) throw new NotFoundException('Webhook 不存在');
    await this.hookRepo.delete(id);
    return { id };
  }

  async testWebhook(id: number) {
    const row = await this.hookRepo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Webhook 不存在');
    return this.deliver(row, 'webhook.test', { ok: true, message: '这是一条测试事件' });
  }

  /**
   * 触发事件：把 payload 投递给所有订阅该事件且启用的 Webhook。
   * 异步、不阻塞主流程；单个 Webhook 失败不影响其它。
   */
  async trigger(event: string, payload: any): Promise<void> {
    const teamId = payload?.teamId ?? null;
    const hooks = await this.hookRepo.find({ where: { status: 'active' } });
    // 只投给同一个团队的 Webhook（或平台级 hook）：否则 A 团队的内容会被推给 B 团队配置的回调地址
    const matched = hooks.filter(
      (h) => this.parse(h.events).includes(event) && (h.teamId === null || teamId === null || Number(h.teamId) === Number(teamId)),
    );
    for (const h of matched) {
      try {
        const ok = await this.deliver(h, event, payload);
        h.lastStatus = ok ? 'success' : 'failed';
        h.lastError = ok ? null : 'no response';
      } catch (e) {
        h.lastStatus = 'failed';
        h.lastError = (e as Error)?.message?.slice(0, 500) || 'deliver error';
      }
      h.lastFiredAt = new Date();
      await this.hookRepo.save(h);
    }
  }

  private async deliver(hook: Webhook, event: string, payload: any): Promise<boolean> {
    const body = JSON.stringify({ event, payload, timestamp: Date.now() });
    const sig = createHmac('sha256', hook.secret).update(body).digest('hex');
    const res = await fetch(hook.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-webhook-signature': `sha256=${sig}` },
      body,
      signal: AbortSignal.timeout(8000),
    } as RequestInit);
    return res.ok;
  }

  private parse(raw?: string | null): string[] {
    if (!raw) return [];
    try {
      const v = JSON.parse(raw);
      return Array.isArray(v) ? v.map(String) : [];
    } catch {
      return [];
    }
  }

  private toHookView(r: Webhook) {
    return {
      id: r.id,
      teamId: r.teamId,
      url: r.url,
      events: this.parse(r.events),
      status: r.status,
      lastStatus: r.lastStatus,
      lastError: r.lastError,
      lastFiredAt: r.lastFiredAt,
      createdAt: r.createdAt,
    };
  }
}
