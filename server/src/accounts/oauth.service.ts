import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { OAuthState } from './entities/oauth-state.entity';
import { AccountsService } from './accounts.service';
import { AuditService } from '../common/audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PlatformAppService } from '../common/platform-app.service';

/** 授权态有效期：10 分钟 */
const STATE_TTL_MS = 10 * 60 * 1000;

/** 提前刷新窗口（分钟）：登录态剩余不足该时长就续期，默认 2 小时 */
const REFRESH_AHEAD_MINUTES = 120;

export interface TokenRefreshOutcome {
  accountId: number;
  platform: string;
  ok: boolean;
  reason?: string;
}

function base64url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * 账号 OAuth 授权服务。
 *
 * 流程：
 *  1. `start(accountId)`：校验平台应用已配置 → 生成 state + PKCE → 返回平台授权 URL；
 *  2. 用户在平台完成授权，浏览器回调 `GET /api/accounts/oauth/callback?code&state`；
 *  3. `callback(code, state)`：校验 state（一次性 / 10 分钟）→ 用 code 换 access_token →
 *     加密写入账号凭证 → 账号恢复可用 → 落审计 + 通知。
 *
 * 没有回调公网域名时（本地 / 内网），可用 `exchange(accountId, code)` 手动粘贴 code 完成绑定，
 * 两者走同一套换取令牌与落库逻辑。access_token 全程只在服务端内存里流转，不落日志、不出接口。
 */
@Injectable()
export class OAuthService {
  private readonly logger = new Logger(OAuthService.name);

  constructor(
    @InjectRepository(OAuthState) private readonly repo: Repository<OAuthState>,
    private readonly accounts: AccountsService,
    private readonly apps: PlatformAppService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /** 发起授权：返回平台授权地址（前端直接跳转） */
  async start(accountId: number, operator?: { userId?: number; userName?: string }) {
    const account: any = await this.accounts.detail(accountId);
    const cfg = await this.apps.get(account.platform);

    if (!cfg.appId) {
      throw new BadRequestException(
        `平台「${account.platform}」尚未配置开放平台应用，请先到「系统设置 → 平台配置」填写 appId / appSecret`,
      );
    }
    if (!cfg.authorizeUrl) {
      throw new BadRequestException(`平台「${account.platform}」未配置授权地址，无法发起 OAuth`);
    }

    // 顺手清理过期授权态，避免表无限增长
    await this.repo.delete({ expiresAt: LessThan(new Date(Date.now() - 86_400_000)) });

    const state = randomUUID().replace(/-/g, '');
    const verifier = base64url(randomBytes(32));
    const challenge = base64url(createHash('sha256').update(verifier).digest());
    const expiresAt = new Date(Date.now() + STATE_TTL_MS);

    await this.repo.save(
      this.repo.create({
        state,
        accountId,
        platform: account.platform,
        codeVerifier: verifier,
        redirectUri: cfg.redirectUri,
        expiresAt,
        used: false,
      }),
    );

    const params = new URLSearchParams({
      response_type: 'code',
      state,
      redirect_uri: cfg.redirectUri,
      scope: cfg.scope || '',
      code_challenge: challenge,
      code_challenge_method: 'S256',
    });
    // 微信系用 appid，其余平台用 client_id；两个都带可兼容绝大多数开放平台
    params.set(account.platform === 'wechat' ? 'appid' : 'client_id', cfg.appId);

    const authorizationUrl = `${cfg.authorizeUrl}${cfg.authorizeUrl.includes('?') ? '&' : '?'}${params.toString()}`;
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      accountId,
      action: 'account.oauth_start',
      targetType: 'account',
      targetId: accountId,
      detail: { platform: account.platform, redirectUri: cfg.redirectUri },
    });

    return {
      platform: account.platform,
      authorizationUrl,
      state,
      redirectUri: cfg.redirectUri,
      expiresAt,
    };
  }

  /** 平台回调：校验 state → 换令牌 → 绑定凭证 */
  async callback(code: string, state: string) {
    if (!code || !state) throw new BadRequestException('缺少 code 或 state 参数');

    const row = await this.repo.findOne({ where: { state } });
    if (!row) throw new BadRequestException('授权状态无效，请重新发起授权');
    if (row.used) throw new BadRequestException('该授权链接已使用，请重新发起');
    if (row.expiresAt.getTime() < Date.now()) throw new BadRequestException('授权已过期（超过 10 分钟），请重新发起');

    // 原子消费 state：并发回调 / 重放只能有一个成功。
    // 先抢占再换令牌，避免两个回调同时通过 used 检查、重复用同一个 code 换令牌。
    const claim = await this.repo.update({ id: row.id, used: false }, { used: true });
    if (claim.affected === 0) throw new BadRequestException('该授权链接已被使用，请重新发起');

    const cfg = await this.apps.get(row.platform);
    const token = await this.exchangeToken(cfg, code, row.codeVerifier || '', row.redirectUri || cfg.redirectUri);

    const view = await this.applyToken(row.accountId, row.platform, token);
    return { ok: true, platform: row.platform, account: view };
  }

  /**
   * 手动绑定：本地 / 内网没有公网回调地址时，把平台返回的 code 直接贴回来。
   * 全程仍走真实的令牌交换接口，不跳过校验。
   */
  async exchange(accountId: number, code: string, operator?: { userId?: number; userName?: string }) {
    if (!code?.trim()) throw new BadRequestException('请填写平台返回的授权 code');
    const account: any = await this.accounts.detail(accountId);
    const cfg = await this.apps.get(account.platform);
    if (!cfg.appId || !cfg.appSecret) {
      throw new BadRequestException(
        `平台「${account.platform}」缺少 appId / appSecret，请先在「平台配置」补全后再绑定`,
      );
    }

    const token = await this.exchangeToken(cfg, code.trim(), '', cfg.redirectUri);
    const view = await this.applyToken(accountId, account.platform, token);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      accountId,
      action: 'account.oauth_exchange',
      targetType: 'account',
      targetId: accountId,
      detail: { platform: account.platform, mode: 'manual_code' },
    });
    return { ok: true, platform: account.platform, account: view };
  }

  /**
   * 批量刷新即将过期的 OAuth 令牌（定时任务 / 管理端手动触发）。
   *
   * 单账号失败不影响其它账号；失败只写 lastError 并通知，不直接把账号置为过期
   * （平台偶发 5xx 不应该让整个账号下线，是否过期交给健康巡检按时间判定）。
   */
  async refreshExpiring(options: { aheadMinutes?: number; limit?: number } = {}) {
    const ahead = Math.max(1, options.aheadMinutes ?? Number(process.env.OAUTH_REFRESH_AHEAD_MINUTES || REFRESH_AHEAD_MINUTES));
    const deadline = new Date(Date.now() + ahead * 60_000);
    const rows = await this.accounts.findExpiringOAuth(deadline, options.limit ?? 50);

    const results: TokenRefreshOutcome[] = [];
    for (const row of rows) {
      try {
        await this.refreshOne(row.id);
        results.push({ accountId: row.id, platform: row.platform, ok: true });
      } catch (e: any) {
        const reason = e?.message || String(e);
        results.push({ accountId: row.id, platform: row.platform, ok: false, reason });
        await this.accounts.markRefreshFailure(row.id, reason).catch(() => undefined);
        void this.notifications.push({
          level: 'warning',
          category: 'account',
          title: '账号令牌自动刷新失败',
          text: `账号 @${row.accountName}（${row.platform}）令牌刷新失败：${reason}，请重新授权`,
          linkPath: '/accounts/list',
          source: 'account.oauth_refresh',
          teamId: row.teamId ?? undefined,
          dedupeKey: `account.oauth_refresh:${row.id}`,
        });
        this.logger.warn(`账号 #${row.id}（${row.platform}）令牌刷新失败：${reason}`);
      }
      // 平台通常限制短时间内的刷新频率，批量时留出间隔
      if (rows.length > 1) await new Promise((r) => setTimeout(r, 200));
    }

    const refreshed = results.filter((r) => r.ok).length;
    this.logger.log(`OAuth 令牌刷新：检查 ${rows.length} 个，成功 ${refreshed}，失败 ${rows.length - refreshed}`);
    return { checked: rows.length, refreshed, failed: rows.length - refreshed, results };
  }

  /** 刷新中的账号：refresh_token 多数平台是一次性轮换，同账号并发刷新会互相顶掉 */
  private readonly refreshing = new Set<number>();

  /** 刷新单个账号的令牌（成功返回账号视图，失败抛 BadRequestException 并透传平台原因） */
  async refreshOne(accountId: number) {
    if (this.refreshing.has(accountId)) {
      throw new BadRequestException('该账号正在刷新令牌，请稍后重试');
    }
    this.refreshing.add(accountId);
    try {
      return await this.doRefresh(accountId);
    } finally {
      this.refreshing.delete(accountId);
    }
  }

  private async doRefresh(accountId: number) {
    const account: any = await this.accounts.detail(accountId);
    if (account.authType !== 'oauth') {
      throw new BadRequestException('该账号不是 OAuth 授权，无法刷新令牌');
    }

    const cred = this.parseCredentialJson(await this.accounts.credentialOf(accountId));
    const refreshToken = String(cred.refreshToken || '');
    if (!refreshToken) {
      throw new BadRequestException('凭证中没有 refresh_token，请在账号列表重新授权');
    }

    const cfg = await this.apps.get(account.platform);
    if (!cfg.appId || !cfg.appSecret) {
      throw new BadRequestException(`平台「${account.platform}」缺少 appId / appSecret，请先在「平台配置」补全`);
    }
    // 刷新端点与授权端点常常不同（如抖音），未单独配置时回退 tokenUrl
    const url = cfg.refreshUrl || cfg.tokenUrl;
    if (!url) {
      throw new BadRequestException(`平台「${account.platform}」未配置令牌接口，无法刷新`);
    }

    const body = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken });
    if (cfg.platform === 'wechat') {
      body.set('appid', cfg.appId);
      body.set('secret', cfg.appSecret);
    } else {
      body.set('client_id', cfg.appId);
      body.set('client_secret', cfg.appSecret);
    }
    const token = await this.postToken(url, body, '刷新令牌');

    const expiresIn = Number(token.expires_in ?? token.expiresIn ?? 0);
    const merged = {
      ...cred,
      accessToken: token.access_token || token.accessToken,
      // 平台不返回新的 refresh_token 时必须保留旧的，否则下一次刷新就断了
      refreshToken: token.refresh_token || token.refreshToken || refreshToken,
      openId: token.open_id || token.openid || cred.openId || '',
      tokenType: token.token_type || cred.tokenType || 'Bearer',
      scope: token.scope || cred.scope || '',
      expiresAt: expiresIn > 0 ? new Date(Date.now() + expiresIn * 1000).toISOString() : null,
      platform: account.platform,
      authorizedAt: cred.authorizedAt || null,
      refreshedAt: new Date().toISOString(),
    };
    const view = await this.accounts.applyOAuthToken(accountId, JSON.stringify(merged), expiresIn || undefined);

    await this.audit.record({
      accountId,
      action: 'account.oauth_refresh',
      targetType: 'account',
      targetId: accountId,
      detail: { platform: account.platform, expiresInSec: expiresIn || null },
    });
    this.logger.log(`账号 #${accountId}（${account.platform}）令牌刷新成功，有效期 ${expiresIn || '未知'}s`);
    return view;
  }

  /** 用授权码换取令牌（真实 HTTP，失败信息透传平台原因） */
  private async exchangeToken(
    cfg: { platform: string; appId: string; appSecret: string; tokenUrl: string; redirectUri: string },
    code: string,
    verifier: string,
    redirectUri: string,
  ): Promise<any> {
    if (!cfg.tokenUrl) throw new BadRequestException('平台未配置令牌接口（tokenUrl），请到平台配置补全');

    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri || cfg.redirectUri,
    });
    if (cfg.platform === 'wechat') {
      body.set('appid', cfg.appId);
      body.set('secret', cfg.appSecret);
    } else {
      body.set('client_id', cfg.appId);
      body.set('client_secret', cfg.appSecret);
    }
    if (verifier) body.set('code_verifier', verifier);

    return this.postToken(cfg.tokenUrl, body, '换取令牌');
  }

  /** 统一的令牌端点调用：超时、HTTP 错误与 access_token 缺失都在这里收敛 */
  private async postToken(url: string, body: URLSearchParams, action: string): Promise<any> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
        body: body.toString(),
        signal: controller.signal,
      });
      const text = await res.text();
      let data: any = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = null;
      }
      if (!res.ok) {
        throw new BadRequestException(
          `${action}失败（HTTP ${res.status}）：${data?.error_description || data?.errmsg || data?.message || text.slice(0, 200)}`,
        );
      }
      if (!data?.access_token && !data?.accessToken) {
        throw new BadRequestException(`平台未返回 access_token：${data?.errmsg || data?.message || text.slice(0, 200)}`);
      }
      return data;
    } catch (e: any) {
      if (e instanceof BadRequestException) throw e;
      throw new BadRequestException(
        e?.name === 'AbortError' ? `${action}接口超时（>10s），请稍后重试` : `${action}接口调用失败：${e?.message || e}`,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  /** 解析已加密落库的凭证 JSON；裸 token / cookie 返回空对象 */
  private parseCredentialJson(raw: string): Record<string, any> {
    const text = String(raw || '').trim();
    if (!text.startsWith('{')) return {};
    try {
      const parsed = JSON.parse(text);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  /** 把令牌写入账号（加密存储），并恢复账号可用状态 */
  private async applyToken(accountId: number, platform: string, token: any) {
    const expiresIn = Number(token.expires_in ?? token.expiresIn ?? 0);
    const credential = JSON.stringify({
      accessToken: token.access_token || token.accessToken,
      refreshToken: token.refresh_token || token.refreshToken || '',
      openId: token.open_id || token.openid || token.uid || '',
      tokenType: token.token_type || 'Bearer',
      scope: token.scope || '',
      expiresAt: expiresIn > 0 ? new Date(Date.now() + expiresIn * 1000).toISOString() : null,
      platform,
      authorizedAt: new Date().toISOString(),
    });

    const view = await this.accounts.applyOAuthToken(accountId, credential, expiresIn || undefined);

    void this.notifications.push({
      level: 'success',
      category: 'account',
      title: '账号授权成功',
      text: `账号 @${view.accountName}（${platform}）已完成 OAuth 授权，可正常发布`,
      linkPath: '/accounts/list',
      source: 'account.oauth',
      teamId: view.teamId ?? undefined,
      dedupeKey: `account.oauth:${accountId}`,
    });
    this.logger.log(`账号 #${accountId}（${platform}）OAuth 绑定成功`);
    return view;
  }
}
