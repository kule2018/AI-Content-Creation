import { Logger } from '@nestjs/common';
import type {
  PlatformMetrics,
  PlatformPublisher,
  PublishPayload,
  PublishResult,
  PublisherAccount,
} from '../publisher.interface';

/** 通用平台发布器配置（来自自定义平台配置） */
export interface GenericPlatformConfig {
  code: string;
  label: string;
  /** 真实发布接口地址；留空表示尚未接入，发布会返回 APP_NOT_CONFIGURED */
  apiBase?: string | null;
  /** 内容数据接口（可选，未配置则不支持数据回填） */
  statsUrl?: string | null;
  /** cookie / api / oauth */
  authType?: string;
  /** 开放平台应用 ID（发布时在 query 带 client_id） */
  appId?: string | null;
  /** 开放平台应用密钥（已解密，发布时在 query 带 client_secret） */
  appSecret?: string | null;
  /** 授权地址（OAuth） */
  authorizeUrl?: string | null;
  tokenUrl?: string | null;
  /** 素材上传接口（图片/视频发布前先上传拿 media_id） */
  uploadUrl?: string | null;
  redirectUri?: string | null;
  scope?: string | null;
}

/**
 * 通用平台发布器（手动接入更多平台的执行器）。
 *
 * 与内置发布器同一套契约与错误码：
 *  - 配置 apiBase：POST JSON，鉴权头按 authType 选择 Cookie / Bearer，解析 postId / id；
 *  - 未配置 apiBase：返回 APP_NOT_CONFIGURED 转人工，不再伪造发布成功。
 */
export class GenericPublisher implements PlatformPublisher {
  readonly platform: string;
  private config: GenericPlatformConfig;
  private readonly logger = new Logger('GenericPublisher');

  constructor(config: GenericPlatformConfig) {
    this.config = { ...config };
    this.platform = config.code;
  }

  /** 平台配置变更后热更新（避免重建实例） */
  updateConfig(config: GenericPlatformConfig): void {
    this.config = { ...config };
  }

  async authenticate(account: PublisherAccount): Promise<{ ok: boolean; message?: string }> {
    if (!account.credential) return { ok: false, message: '未配置凭证（AUTH_MISSING）' };
    return { ok: true, message: '凭证已配置（通用发布器不做在线校验）' };
  }

  async publish(payload: PublishPayload, account: PublisherAccount): Promise<PublishResult> {
    const auth = await this.authenticate(account);
    if (!auth.ok) return { ok: false, errorCode: 'AUTH_MISSING', message: auth.message };

    if (!payload.body?.trim() && !payload.assetKeys?.length) {
      return { ok: false, errorCode: 'CONTENT_EMPTY', message: '正文与素材均为空，平台拒绝发布' };
    }

    const apiBase = this.config.apiBase?.trim();
    if (!apiBase) {
      return {
        ok: false,
        errorCode: 'APP_NOT_CONFIGURED',
        message: `自定义平台 ${this.config.label || this.platform} 未配置发布接口（apiBase），任务转人工处理`,
      };
    }

    if (process.env.PUBLISH_MOCK_FAIL === '1') {
      return { ok: false, errorCode: 'PLATFORM_ERROR', message: '模拟平台返回错误（PUBLISH_MOCK_FAIL=1）' };
    }

    try {
      // 素材上传：配置了 uploadUrl 时先把图片/视频上传拿 media_id
      let assetKeys = payload.assetUrls && payload.assetUrls.length ? payload.assetUrls : payload.assetKeys;
      const uploadUrl = this.config.uploadUrl?.trim();
      if (uploadUrl && (payload.assetUrls?.length || payload.assetFiles?.length)) {
        const ids: string[] = [];
        for (const url of payload.assetUrls || []) {
          const up = await this.uploadGeneric(url, account);
          if (!up) {
            return { ok: false, errorCode: 'PLATFORM_ERROR', message: '素材上传未返回 media_id，发布中止' };
          }
          ids.push(up);
        }
        if (ids.length) assetKeys = ids;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10_000);
      const headers: Record<string, string> = { 'content-type': 'application/json', accept: 'application/json' };
      const authType = (this.config.authType || 'api').toLowerCase();
      if (authType === 'cookie') headers.cookie = account.credential;
      else headers.authorization = `Bearer ${account.credential}`;

      const url = this.withQuery(apiBase, this.appQuery());
      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          title: payload.title,
          body: payload.body,
          assetKeys,
          accountUid: account.accountUid,
        }),
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (res.status === 429) {
        return { ok: false, errorCode: 'RATE_LIMITED', message: '平台限流（HTTP 429），任务将重新排队' };
      }
      if (!res.ok) {
        return { ok: false, errorCode: 'PLATFORM_ERROR', message: `平台返回 HTTP ${res.status}` };
      }
      let data: any = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }
      const postId = data?.postId || data?.post_id || data?.id || data?.data?.id;
      if (!postId) {
        return { ok: false, errorCode: 'PLATFORM_ERROR', message: '平台未返回内容 ID，请检查接口返回格式' };
      }
      this.logger.log(`[${this.platform}] 发布任务 #${payload.taskId} 成功 → ${postId}`);
      return { ok: true, platformPostId: String(postId), message: '发布成功' };
    } catch (e: any) {
      const aborted = e?.name === 'AbortError';
      return {
        ok: false,
        errorCode: aborted ? 'RATE_LIMITED' : 'PLATFORM_ERROR',
        message: aborted ? '平台接口超时' : e?.message || '平台接口调用失败',
      };
    }
  }

  /** 开放平台应用凭据（client_id / client_secret）附加到 query */
  private appQuery(): Record<string, string> {
    const q: Record<string, string> = {};
    if (this.config.appId) q.client_id = this.config.appId as string;
    if (this.config.appSecret) q.client_secret = this.config.appSecret as string;
    return q;
  }

  /** 拼接 query（自动处理已有 ?） */
  private withQuery(base: string, query: Record<string, string>): string {
    const entries = Object.entries(query).filter(([, v]) => v);
    if (!entries.length) return base;
    const qs = new URLSearchParams(entries).toString();
    return `${base}${base.includes('?') ? '&' : '?'}${qs}`;
  }

  /** 素材上传：POST {url,type} 到 uploadUrl，解析 media_id / id */
  private async uploadGeneric(url: string, account: PublisherAccount): Promise<string | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    const headers: Record<string, string> = { 'content-type': 'application/json', accept: 'application/json' };
    const authType = (this.config.authType || 'api').toLowerCase();
    if (authType === 'cookie') headers.cookie = account.credential;
    else headers.authorization = `Bearer ${account.credential}`;
    try {
      const res = await fetch(this.config.uploadUrl as string, {
        method: 'POST',
        headers,
        body: JSON.stringify({ url, type: 'image' }),
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));
      if (!res.ok) return null;
      const data: any = await res.json().catch(() => null);
      const id = data?.media_id || data?.id || data?.mediaId || data?.data?.id;
      return id ? String(id) : null;
    } catch {
      return null;
    }
  }

  async healthCheck(account: PublisherAccount): Promise<{ ok: boolean; message?: string }> {
    return this.authenticate(account);
  }

  async fetchStats(account: PublisherAccount, platformPostId: string): Promise<PlatformMetrics> {
    void account;
    const statsUrl = this.config.statsUrl?.trim();
    if (!statsUrl) {
      return { ok: false, errorCode: 'NOT_SUPPORTED', message: '自定义平台未配置数据接口，暂不支持自动回填' };
    }
    try {
      const url = this.withQuery(`${statsUrl}?id=${encodeURIComponent(platformPostId)}`, this.appQuery());
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10_000);
      const res = await fetch(url, { signal: controller.signal }).finally(() => clearTimeout(timer));
      if (!res.ok) return { ok: false, errorCode: 'PLATFORM_ERROR', message: `数据接口 HTTP ${res.status}` };
      const data: any = await res.json().catch(() => null);
      const pick = (keys: string[]) => {
        for (const k of keys) {
          const n = Number(data?.[k] ?? data?.data?.[k]);
          if (Number.isFinite(n)) return n;
        }
        return undefined;
      };
      return {
        ok: true,
        platformPostId,
        views: pick(['views', 'view_count']),
        likes: pick(['likes', 'like_count']),
        comments: pick(['comments', 'comment_count']),
        shares: pick(['shares', 'share_count']),
        collects: pick(['collects', 'collect_count']),
        raw: JSON.stringify(data ?? null).slice(0, 4000),
      };
    } catch (e: any) {
      return { ok: false, errorCode: 'PLATFORM_ERROR', message: e?.message || '数据接口调用失败' };
    }
  }
}
