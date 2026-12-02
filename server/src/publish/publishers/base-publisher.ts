import { Injectable, Logger } from '@nestjs/common';
import { PlatformAppService, type PlatformAppConfig } from '../../common/platform-app.service';
import type {
  PlatformMetrics,
  PlatformPublisher,
  PublishPayload,
  PublishResult,
  PublisherAccount,
} from '../publisher.interface';

/** 凭证结构：既支持裸 token / cookie，也支持 OAuth 返回的 JSON */
interface ParsedCredential {
  token: string;
  openId: string;
  cookie: string;
  raw: string;
}

/** HTTP 响应包装 */
interface HttpResult {
  ok: boolean;
  status: number;
  data: any;
  text: string;
}

/**
 * 平台发布器公共基类（真实开放平台调用）。
 *
 * 与旧版「演示成功」的关键差异：
 *  - 未配置开放平台接口（appId / publishUrl）时返回 APP_NOT_CONFIGURED，让任务进入人工处理，
 *    不再伪造 platformPostId；
 *  - 统一的超时、状态码映射（429 → RATE_LIMITED）与平台错误文案提取；
 *  - 同一份配置支撑授权、发布、数据回填三条链路（PlatformAppService）。
 *
 * 边界：平台间的参数差异放在子类 buildBody()，素材二进制上传（视频/图片）需先经素材中心的
 * 平台适配产出可访问 URL，再由平台侧「上传素材 → 创建内容」两步完成；本基类负责第二步。
 */
@Injectable()
export abstract class BasePublisher implements PlatformPublisher {
  abstract readonly platform: string;
  /** 平台开放平台主域（仅用于文档与错误提示） */
  protected abstract readonly apiBase: string;
  protected readonly logger = new Logger(this.constructor.name);
  /** 单次请求超时（毫秒） */
  protected timeoutMs = 10_000;
  /** 素材上传方式：默认 JSON 契约，二进制直传平台在子类改成 multipart */
  readonly uploadMode: 'json' | 'multipart' = 'json';

  constructor(protected readonly apps: PlatformAppService) {}

  /* ==================== 对外能力 ==================== */

  async authenticate(account: PublisherAccount): Promise<{ ok: boolean; message?: string }> {
    if (!account.credential) return { ok: false, message: '未配置凭证（AUTH_MISSING）' };
    const cfg = await this.apps.get(this.platform);

    // 未配置账号信息接口：只做本地校验，不假装「已验证」
    if (!cfg.userInfoUrl) return { ok: true, message: '凭证已配置（未设置账号信息接口，跳过在线校验）' };

    try {
      const res = await this.request('GET', cfg.userInfoUrl, {
        account,
        query: this.authQuery(account, cfg),
      });
      if (res.status === 401 || res.status === 403) {
        return { ok: false, message: `登录态已失效（HTTP ${res.status}），请重新授权` };
      }
      if (!res.ok) return { ok: false, message: `账号信息接口异常（HTTP ${res.status}）：${this.errText(res)}` };
      return { ok: true, message: '登录态有效' };
    } catch (e: any) {
      return { ok: false, message: `连通性异常：${e?.message || e}` };
    }
  }

  async publish(payload: PublishPayload, account: PublisherAccount): Promise<PublishResult> {
    if (!account.credential) return { ok: false, errorCode: 'AUTH_MISSING', message: '账号未配置凭证' };
    if (!payload.body?.trim() && !payload.assetKeys?.length) {
      return { ok: false, errorCode: 'CONTENT_EMPTY', message: '正文与素材均为空，平台拒绝发布' };
    }

    const cfg = await this.apps.get(this.platform);
    if (!cfg.publishUrl) {
      return {
        ok: false,
        errorCode: 'APP_NOT_CONFIGURED',
        message:
          `${this.platform} 未配置开放平台发布接口：请在「系统设置 → 平台配置」填写应用凭证与发布接口，` +
          `或改用 RPA 通道；为避免「看起来发了」，本任务不会伪造成功`,
      };
    }

    // 显式测试开关：只用于验证重试链路，不影响真实配置
    if (process.env.PUBLISH_MOCK_FAIL === '1') {
      return { ok: false, errorCode: 'PLATFORM_ERROR', message: '模拟平台返回错误（PUBLISH_MOCK_FAIL=1）' };
    }

    try {
      // 两步发布第一步：平台配置了素材上传接口时，先把图片/视频上传换成 media_id
      let mediaIds: string[] | undefined;
      const uploadUrl = (cfg as any)?.uploadUrl;
      if (uploadUrl && (payload.assetUrls?.length || payload.assetFiles?.length)) {
        const ids: string[] = [];
        const urls = payload.assetUrls || [];
        const files = payload.assetFiles || [];
        const total = Math.max(urls.length, files.length);
        for (let i = 0; i < total; i += 1) {
          const file = files[i];
          const url = urls[i] || '';
          const lower = String(url || file?.name || '').toLowerCase();
          const type =
            file?.type ||
            (/\.(mp4|mov|webm|m3u8|avi|mkv)(\?|$)/.test(lower) ? 'video' : 'image');
          const up = await this.uploadAsset({ assetUrl: url, type, name: payload.title, file }, account);
          if (!up.ok) {
            return {
              ok: false,
              errorCode: up.errorCode || 'PLATFORM_ERROR',
              message: `素材上传失败：${up.message || '未知错误'}`,
            };
          }
          if (up.mediaId) ids.push(up.mediaId);
        }
        if (ids.length) mediaIds = ids;
      }
      // 上传成功用 media_id 发布；未配置上传接口时保持原有「素材 URL 透传」行为
      const bodyPayload: PublishPayload = mediaIds
        ? { ...payload, assetKeys: mediaIds, assetUrls: undefined }
        : payload;

      const res = await this.request('POST', cfg.publishUrl, {
        account,
        body: this.buildBody(bodyPayload, account, cfg),
        query: this.authQuery(account, cfg),
      });

      if (res.status === 429) {
        return { ok: false, errorCode: 'RATE_LIMITED', message: '平台限流（HTTP 429），任务将重新排队' };
      }
      if (!res.ok) {
        return { ok: false, errorCode: this.errorCodeOf(res.status), message: `平台返回 HTTP ${res.status}：${this.errText(res)}` };
      }
      if (this.platformRejected(res.data)) {
        return { ok: false, errorCode: 'PLATFORM_ERROR', message: `平台拒绝发布：${this.errText(res)}` };
      }

      const postId = this.extractPostId(res.data);
      if (!postId) {
        return { ok: false, errorCode: 'PLATFORM_ERROR', message: `平台未返回内容 ID：${this.errText(res)}` };
      }
      this.logger.log(`[${this.platform}] 任务 #${payload.taskId} 发布成功 → ${postId}`);
      return { ok: true, platformPostId: postId, message: '发布成功' };
    } catch (e: any) {
      const aborted = e?.name === 'AbortError';
      return {
        ok: false,
        errorCode: aborted ? 'RATE_LIMITED' : 'PLATFORM_ERROR',
        message: aborted ? `平台接口超时（>${this.timeoutMs}ms）` : e?.message || '平台接口调用失败',
      };
    }
  }

  async healthCheck(account: PublisherAccount): Promise<{ ok: boolean; message?: string }> {
    return this.authenticate(account);
  }

  /**
   * 平台素材上传：
   *  - uploadMode='json'（默认）：POST JSON `{url,type,name}` 到 uploadUrl（通用契约，重定向到平台的 OSS 网关）；
   *  - uploadMode='multipart'：multipart/form-data 二进制直传（抖音 / 小红书 / B 站 / 快手 / 微信 / 微博）。
   *
   * 约定：不伪造 mediaId，避免「看起来上传成功、其实发布失败」。
   */
  async uploadAsset(
    payload: {
      assetUrl: string;
      type: string;
      name?: string;
      file?: { data: Buffer; mimeType: string; name: string };
    },
    account: PublisherAccount,
  ): Promise<import('../publisher.interface').MediaUploadResult> {
    const cfg = await this.apps.get(this.platform);
    const uploadUrl = (cfg as any)?.uploadUrl;
    if (!uploadUrl) {
      return {
        ok: false,
        errorCode: 'NOT_SUPPORTED',
        message: `${this.platform} 未配置素材上传接口，无法完成图片/视频发布；请在「平台配置」补充 uploadUrl`,
      };
    }
    if (!account.credential) return { ok: false, errorCode: 'AUTH_MISSING', message: '账号未配置凭证' };
    try {
      const res =
        this.uploadMode === 'multipart'
          ? await this.uploadAssetMultipart(payload, account, cfg)
          : await this.request('POST', uploadUrl, {
              account,
              body: { url: payload.assetUrl, type: payload.type, name: payload.name },
              query: this.authQuery(account, cfg),
            });
      if (!res.ok) {
        return { ok: false, errorCode: this.errorCodeOf(res.status), message: `素材上传 HTTP ${res.status}：${this.errText(res)}` };
      }
      const mediaId = this.deepFind(res.data, ['media_id', 'video_id', 'photo_id', 'file_id', 'upload_id', 'id']);
      if (!mediaId) return { ok: false, errorCode: 'PLATFORM_ERROR', message: `素材上传未返回 media_id：${this.errText(res)}` };
      return { ok: true, mediaId: String(mediaId) };
    } catch (e: any) {
      return { ok: false, errorCode: 'PLATFORM_ERROR', message: `素材上传失败：${e?.message || e}` };
    }
  }

  /** multipart 表单字段名：子类按平台文档覆盖 */
  protected uploadFieldOf(type: string): string {
    return type === 'video' ? 'video' : 'file';
  }

  /** multipart 附带的额外表单字段（如微信素材接口要求 type=video） */
  protected uploadExtraFields(type: string): Record<string, string> {
    return { type };
  }

  /** multipart 素材上传：没有二进制时先按 assetUrl 拉一次，任一环节失败都明确报错 */
  protected async uploadAssetMultipart(
    payload: { assetUrl: string; type: string; name?: string; file?: { data: Buffer; mimeType: string; name: string } },
    account: PublisherAccount,
    cfg: PlatformAppConfig,
  ): Promise<HttpResult> {
    let file = payload.file;
    if (!file) {
      if (!payload.assetUrl) {
        return { ok: false, status: 400, data: null, text: '缺少素材二进制与可拉取 URL' };
      }
      file = await this.fetchBinary(payload.assetUrl);
    }
    const uploadUrl = (cfg as any).uploadUrl as string;
    return this.multipart(
      uploadUrl,
      {
        field: this.uploadFieldOf(payload.type),
        file,
        fields: {
          ...this.uploadExtraFields(payload.type),
          ...(payload.name ? { title: payload.name } : {}),
        },
      },
      account,
      this.authQuery(account, cfg),
    );
  }

  /** 按 URL 拉取素材二进制（本地驱动 / S3 公网地址均可），默认上限 200MB */
  protected async fetchBinary(url: string): Promise<{ data: Buffer; mimeType: string; name: string }> {
    const fetchImpl: any = (globalThis as any).fetch;
    if (typeof fetchImpl !== 'function') throw new Error('当前 Node 运行时不支持 fetch，请升级到 Node 18+');
    const maxBytes = Number(process.env.PUBLISH_ASSET_MAX_BYTES || 200 * 1024 * 1024);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(this.timeoutMs, 60_000));
    try {
      const res = await fetchImpl(url, { signal: controller.signal });
      if (!res.ok) throw new Error(`素材拉取失败 HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > maxBytes) throw new Error(`素材超过直传上限（${buf.length} > ${maxBytes}）`);
      const name = decodeURIComponent(String(url).split('/').pop()?.split('?')[0] || 'asset');
      return { data: buf, mimeType: res.headers?.get?.('content-type') || 'application/octet-stream', name };
    } finally {
      clearTimeout(timer);
    }
  }

  /** 通用 multipart 请求：不设置 content-type，交给 fetch 生成 boundary */
  protected async multipart(
    url: string,
    opts: {
      field: string;
      file: { data: Buffer; mimeType: string; name: string };
      fields?: Record<string, string>;
    },
    account: PublisherAccount,
    query?: Record<string, string>,
  ): Promise<HttpResult> {
    const g: any = globalThis;
    if (typeof g.FormData !== 'function' || typeof g.Blob !== 'function') {
      throw new Error('当前 Node 运行时不支持 FormData/Blob，请升级到 Node 18+');
    }
    const form = new g.FormData();
    for (const [k, v] of Object.entries(opts.fields || {})) {
      if (v !== undefined && v !== null && v !== '') form.append(k, String(v));
    }
    form.append(opts.field, new g.Blob([opts.file.data], { type: opts.file.mimeType }), opts.file.name || 'asset');
    return this.requestMultipart(url, form, account, query);
  }

  /** 与 request() 同构，只是 body 换成 FormData */
  protected async requestMultipart(
    url: string,
    form: any,
    account: PublisherAccount,
    query?: Record<string, string>,
  ): Promise<HttpResult> {
    const cred = this.parseCredential(account.credential);
    const headers: Record<string, string> = { accept: 'application/json' };
    if (cred.cookie) headers.cookie = cred.cookie;
    else if (cred.token) headers.authorization = `Bearer ${cred.token}`;

    let target = url;
    const q = Object.fromEntries(Object.entries(query || {}).filter(([, v]) => v !== undefined && v !== ''));
    if (Object.keys(q).length) {
      target += `${url.includes('?') ? '&' : '?'}${new URLSearchParams(q).toString()}`;
    }

    const fetchImpl: any = (globalThis as any).fetch;
    if (typeof fetchImpl !== 'function') throw new Error('当前 Node 运行时不支持 fetch，请升级到 Node 18+');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(this.timeoutMs, 120_000));
    try {
      const res = await fetchImpl(target, { method: 'POST', headers, body: form, signal: controller.signal });
      const text = await res.text();
      let data: any = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = null;
      }
      return { ok: res.ok, status: res.status, data, text: String(text || '').slice(0, 500) };
    } finally {
      clearTimeout(timer);
    }
  }

  async fetchStats(account: PublisherAccount, platformPostId: string): Promise<PlatformMetrics> {
    const cfg = await this.apps.get(this.platform);
    if (!cfg.statsUrl) {
      return { ok: false, errorCode: 'NOT_SUPPORTED', message: `${this.platform} 未配置数据接口，暂不支持自动回填` };
    }
    if (!account.credential) return { ok: false, errorCode: 'AUTH_MISSING', message: '账号未配置凭证' };

    try {
      const res = await this.request('GET', cfg.statsUrl, {
        account,
        query: { ...this.authQuery(account, cfg), id: platformPostId, item_id: platformPostId },
      });
      if (!res.ok) {
        return {
          ok: false,
          errorCode: res.status === 429 ? 'RATE_LIMITED' : 'PLATFORM_ERROR',
          message: `数据接口 HTTP ${res.status}：${this.errText(res)}`,
        };
      }
      const metrics = this.normalizeStats(res.data);
      if (metrics.views === undefined && metrics.likes === undefined && metrics.comments === undefined) {
        return { ok: false, errorCode: 'PLATFORM_ERROR', message: `数据接口未返回可识别指标：${this.errText(res)}` };
      }
      return { ok: true, platformPostId, ...metrics, raw: this.truncateRaw(res.data) };
    } catch (e: any) {
      return { ok: false, errorCode: 'PLATFORM_ERROR', message: `数据接口调用失败：${e?.message || e}` };
    }
  }

  /* ==================== 平台差异钩子 ==================== */

  /**
   * 构造发布请求体。默认字段按主流开放平台命名给出，
   * 平台差异（如抖音用 open_id + video_id）在子类覆盖。
   */
  protected buildBody(payload: PublishPayload, account: PublisherAccount, cfg: PlatformAppConfig): any {
    const cred = this.parseCredential(account.credential);
    void cfg;
    const media = payload.assetUrls?.length ? payload.assetUrls : payload.assetKeys;
    return {
      title: payload.title,
      content: payload.body,
      text: payload.body,
      media,
      account_uid: account.accountUid || cred.openId || undefined,
    };
  }

  /** 鉴权附加参数（多数平台要求 open_id / access_token 同时出现在 query） */
  protected authQuery(account: PublisherAccount, cfg: PlatformAppConfig): Record<string, string> {
    const cred = this.parseCredential(account.credential);
    const out: Record<string, string> = {};
    if (cred.openId) out.open_id = cred.openId;
    if (cfg.appId) out.client_id = cfg.appId;
    return out;
  }

  /** 解析发布结果里的平台内容 ID */
  protected extractPostId(data: any): string | undefined {
    const keys = ['item_id', 'note_id', 'video_id', 'aweme_id', 'post_id', 'article_id', 'id', 'data_id'];
    const found = this.deepFind(data, keys);
    return found === undefined || found === null ? undefined : String(found);
  }

  /** 平台是否用 200 + 业务错误码表示失败 */
  protected platformRejected(data: any): boolean {
    if (!data || typeof data !== 'object') return false;
    const code = data.errcode ?? data.error_code ?? data.code ?? data.err_no;
    if (code === undefined || code === null) return false;
    return ![0, 200, '0', '200', 'ok', 'success'].includes(code as any);
  }

  /** HTTP 状态 → 业务错误码 */
  protected errorCodeOf(status: number): string {
    if (status === 401 || status === 403) return 'AUTH_MISSING';
    if (status === 429) return 'RATE_LIMITED';
    return 'PLATFORM_ERROR';
  }

  /** 从平台响应中提取可读错误文案 */
  protected errText(res: HttpResult): string {
    const d = res.data;
    const msg =
      d?.error?.message ||
      d?.error_description ||
      d?.message ||
      d?.errmsg ||
      d?.msg ||
      d?.data?.description ||
      res.text;
    return String(msg || '').slice(0, 300) || '无返回内容';
  }

  /** 从平台响应中归一化指标（各平台字段名不同，逐层找第一个数字） */
  protected normalizeStats(data: any): Omit<PlatformMetrics, 'ok' | 'platformPostId' | 'raw'> {
    const pick = (keys: string[]): number | undefined => {
      const v = this.deepFind(data, keys);
      const n = Number(v);
      return Number.isFinite(n) ? n : undefined;
    };
    return {
      views: pick(['view_count', 'play_count', 'read_count', 'views', 'play', 'total_view']),
      likes: pick(['like_count', 'digg_count', 'attitudes_count', 'likes', 'praise_count']),
      comments: pick(['comment_count', 'comments_count', 'comments']),
      shares: pick(['share_count', 'reposts_count', 'shares', 'forward_count']),
      collects: pick(['collect_count', 'favorites_count', 'favorite_count', 'collects']),
      followers: pick(['follower_count', 'followers', 'fans_count']),
    };
  }

  /* ==================== 内部工具 ==================== */

  /** 凭证解析：JSON（OAuth）优先，其次裸 token / cookie */
  protected parseCredential(raw: string): ParsedCredential {
    const text = String(raw || '').trim();
    if (text.startsWith('{')) {
      try {
        const j = JSON.parse(text);
        return {
          token: j.accessToken || j.access_token || j.token || '',
          openId: j.openId || j.open_id || j.uid || '',
          cookie: j.cookie || '',
          raw: text,
        };
      } catch {
        /* 解析失败按裸凭证处理 */
      }
    }
    const isCookie = /[=;]/.test(text) && !/^[A-Za-z0-9._~-]+$/.test(text);
    return { token: text, openId: '', cookie: isCookie ? text : '', raw: text };
  }

  /** 统一请求：超时、鉴权头、JSON 解析；失败抛错由调用方映射 */
  protected async request(
    method: 'GET' | 'POST' | 'PUT',
    url: string,
    opts: { account: PublisherAccount; body?: any; query?: Record<string, string> },
  ): Promise<HttpResult> {
    const cred = this.parseCredential(opts.account.credential);
    const headers: Record<string, string> = { accept: 'application/json' };
    if (cred.cookie) headers.cookie = cred.cookie;
    else if (cred.token) headers.authorization = `Bearer ${cred.token}`;

    let target = url;
    const query = Object.fromEntries(Object.entries(opts.query || {}).filter(([, v]) => v !== undefined && v !== ''));
    if (Object.keys(query).length) {
      target += `${url.includes('?') ? '&' : '?'}${new URLSearchParams(query).toString()}`;
    }

    const init: any = { method, headers };
    if (method !== 'GET' && opts.body !== undefined) {
      headers['content-type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    init.signal = controller.signal;

    const fetchImpl: any = (globalThis as any).fetch;
    if (typeof fetchImpl !== 'function') {
      throw new Error('当前 Node 运行时不支持 fetch，请升级到 Node 18+');
    }

    try {
      const res = await fetchImpl(target, init);
      const text = await res.text();
      let data: any = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = null;
      }
      return { ok: res.ok, status: res.status, data, text: String(text || '').slice(0, 500) };
    } finally {
      clearTimeout(timer);
    }
  }

  /** 深度优先查找第一个命中的字段值 */
  protected deepFind(node: any, keys: string[], depth = 0): any {
    if (!node || typeof node !== 'object' || depth > 5) return undefined;
    for (const key of keys) {
      if (node[key] !== undefined && node[key] !== null && node[key] !== '') return node[key];
    }
    for (const value of Object.values(node)) {
      if (value && typeof value === 'object') {
        const hit = this.deepFind(value, keys, depth + 1);
        if (hit !== undefined) return hit;
      }
    }
    return undefined;
  }

  /** 原始响应截断，避免长文本撑爆数据回填表 */
  protected truncateRaw(data: any): string {
    try {
      const raw = JSON.stringify(data ?? null);
      return raw.length > 4000 ? `${raw.slice(0, 4000)}…` : raw;
    } catch {
      return '';
    }
  }
}
