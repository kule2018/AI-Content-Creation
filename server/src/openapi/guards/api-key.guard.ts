import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { createHash } from 'crypto';
import { ApiKey } from '../entities/api-key.entity';

/**
 * API Key 守卫：从 `x-api-key` 或 `Authorization: Bearer` 提取密钥，按 sha256 比对 api_keys。
 * 通过后在 `req.apiKey` 上挂载 { id, teamId, scopes }，供开放端点做团队归属与权限范围校验。
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(@InjectRepository(ApiKey) private readonly repo: Repository<ApiKey>) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const key = this.extractKey(req);
    if (!key) {
      throw new UnauthorizedException('缺少 API Key（请使用 x-api-key 或 Authorization: Bearer 头）');
    }
    const hash = createHash('sha256').update(key).digest('hex');
    const row = await this.repo.findOne({ where: { keyHash: hash, status: 'active' } });
    if (!row) throw new UnauthorizedException('无效的 API Key');
    if (row.expiresAt && row.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException('API Key 已过期');
    }
    row.lastUsedAt = new Date();
    await this.repo.save(row);
    req.apiKey = {
      id: row.id,
      teamId: row.teamId,
      scopes: this.parseScopes(row.scopes),
    };
    return true;
  }

  private extractKey(req: any): string | null {
    const header = req.headers?.['x-api-key'];
    if (header) return String(header);
    const auth = req.headers?.authorization || '';
    if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
    return null;
  }

  private parseScopes(raw?: string | null): string[] {
    if (!raw) return [];
    try {
      const v = JSON.parse(raw);
      return Array.isArray(v) ? v.map(String) : [];
    } catch {
      return [];
    }
  }
}
