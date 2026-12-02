import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SystemConfig } from '../compliance/entities/system-config.entity';
import { CryptoService } from './crypto.service';

/** 平台开放平台应用配置（appSecret 已解密，仅服务端内部使用） */
export interface PlatformAppConfig {
  platform: string;
  appId: string;
  appSecret: string;
  hasSecret: boolean;
  authorizeUrl: string;
  tokenUrl: string;
  /** 刷新令牌接口（未配置时回退 tokenUrl；抖音等平台的刷新端点与授权端点不同） */
  refreshUrl: string;
  publishUrl: string;
  /** 素材上传接口（图片/视频两步发布的第一步，未配置则带媒体发布返回 NOT_SUPPORTED） */
  uploadUrl: string;
  userInfoUrl: string;
  statsUrl: string;
  redirectUri: string;
  scope: string;
  /** oauth：开放平台授权；cookie：浏览器会话；rpa：无官方接口，走 RPA 通道 */
  apiMode: 'oauth' | 'cookie' | 'rpa';
  updatedAt?: Date | null;
}

/** 对外视图：不返回 appSecret */
export type PlatformAppView = Omit<PlatformAppConfig, 'appSecret'> & { configured: boolean };

/**
 * 平台开放平台配置中心。
 *
 * 优先级：数据库配置（平台配置页可改） > 环境变量 > 内置默认端点。
 * 目的：真实发布 / 授权 / 数据回填都从同一处取配置，
 * 未配置时明确返回「未配置」，绝不返回假的发布成功。
 */
@Injectable()
export class PlatformAppService {
  private readonly logger = new Logger(PlatformAppService.name);
  /** 30s 内存缓存：发布 / 回填高频读取，避免每次都查库 */
  private readonly cache = new Map<string, { at: number; cfg: PlatformAppConfig }>();

  constructor(
    @InjectRepository(SystemConfig) private readonly repo: Repository<SystemConfig>,
    private readonly crypto: CryptoService,
  ) {}

  /** 内置默认端点（官方开放平台公开地址，可在平台配置页覆盖） */
  private readonly defaults: Record<string, Partial<PlatformAppConfig>> = {
    douyin: {
      apiMode: 'oauth',
      authorizeUrl: 'https://open.douyin.com/platform/oauth/connect/',
      tokenUrl: 'https://open.douyin.com/oauth/access_token/',
      refreshUrl: 'https://open.douyin.com/oauth/refresh_token/',
      userInfoUrl: 'https://open.douyin.com/oauth/userinfo/',
      publishUrl: 'https://open.douyin.com/api/douyin/v1/video/create/',
      statsUrl: 'https://open.douyin.com/api/douyin/v1/video/list/',
      scope: 'user_info,video.create,video.data',
    },
    xiaohongshu: {
      apiMode: 'oauth',
      authorizeUrl: 'https://ark.xiaohongshu.com/ark/authorization',
      tokenUrl: 'https://ark.xiaohongshu.com/ark/token',
      userInfoUrl: 'https://ark.xiaohongshu.com/ark/user/info',
      publishUrl: 'https://edith.xiaohongshu.com/api/sns/v1/note/publish',
      statsUrl: 'https://edith.xiaohongshu.com/api/sns/v1/note/stat',
      scope: 'note.publish,note.data',
    },
    bilibili: {
      apiMode: 'oauth',
      authorizeUrl: 'https://api.bilibili.com/oauth2/authorize',
      tokenUrl: 'https://api.bilibili.com/oauth2/access_token',
      userInfoUrl: 'https://api.bilibili.com/x/space/myinfo',
      publishUrl: 'https://member.bilibili.com/arcopen/fn/archive/add',
      statsUrl: 'https://member.bilibili.com/arcopen/fn/archive/stat',
      scope: 'user_info,archive.add,archive.data',
    },
    kuaishou: {
      apiMode: 'oauth',
      authorizeUrl: 'https://open.kuaishou.com/oauth2/authorize',
      tokenUrl: 'https://open.kuaishou.com/oauth2/access_token',
      userInfoUrl: 'https://open.kuaishou.com/openapi/user/info',
      publishUrl: 'https://open.kuaishou.com/openapi/photo/publish',
      statsUrl: 'https://open.kuaishou.com/openapi/photo/stat',
      scope: 'user_info,photo.publish,photo.data',
    },
    wechat: {
      apiMode: 'oauth',
      authorizeUrl: 'https://open.weixin.qq.com/connect/oauth2/authorize',
      tokenUrl: 'https://api.weixin.qq.com/sns/oauth2/access_token',
      refreshUrl: 'https://api.weixin.qq.com/sns/oauth2/refresh_token',
      userInfoUrl: 'https://api.weixin.qq.com/sns/userinfo',
      publishUrl: 'https://api.weixin.qq.com/cgi-bin/freepublish/submit',
      statsUrl: 'https://api.weixin.qq.com/datacube/getarticletotal',
      scope: 'snsapi_userinfo',
    },
    weibo: {
      apiMode: 'oauth',
      authorizeUrl: 'https://api.weibo.com/oauth2/authorize',
      tokenUrl: 'https://api.weibo.com/oauth2/access_token',
      userInfoUrl: 'https://api.weibo.com/2/users/show.json',
      publishUrl: 'https://api.weibo.com/2/statuses/share.json',
      statsUrl: 'https://api.weibo.com/2/statuses/count.json',
      scope: 'all',
    },
    // ⚠️ 骨架：以下端点为占位，请按「今日头条开放平台」真实文档补齐，
    // 或在「系统设置 → 平台配置 → 今日头条 → 配置应用」中填写，
    // 或用环境变量注入：PLATFORM_TOUTIAO_AUTHORIZE_URL / TOKEN_URL / PUBLISH_URL / UPLOAD_URL / STATS_URL / USERINFO_URL
    toutiao: {
      apiMode: 'oauth',
      authorizeUrl: '',
      tokenUrl: '',
      userInfoUrl: '',
      publishUrl: '',
      uploadUrl: '',
      statsUrl: '',
      scope: '',
    },
    // ⚠️ 骨架：知乎无官方内容发布 API，走 Cookie 会话 + 自建 RPA/自动化服务。
    // 请在「系统设置 → 平台配置 → 知乎 → 配置应用」填写你的自动化服务地址，
    // 或用环境变量注入：PLATFORM_ZHIHU_PUBLISH_URL / UPLOAD_URL / STATS_URL / USERINFO_URL
    zhihu: {
      apiMode: 'rpa',
      authorizeUrl: '',
      tokenUrl: '',
      userInfoUrl: '',
      publishUrl: '',
      uploadUrl: '',
      statsUrl: '',
      scope: '',
    },
  };

  private configKey(platform: string): string {
    return `platform.app.${platform}`;
  }

  /** 环境变量名：douyin → PLATFORM_DOUYIN_APP_ID */
  private env(platform: string, field: string): string {
    return process.env[`PLATFORM_${platform.toUpperCase()}_${field}`] || '';
  }

  private redirectBase(): string {
    return process.env.PLATFORM_REDIRECT_BASE || 'http://127.0.0.1:3000';
  }

  /** 读取完整配置（含解密后的 appSecret） */
  async get(platform: string, options: { fresh?: boolean } = {}): Promise<PlatformAppConfig> {
    const cached = this.cache.get(platform);
    if (!options.fresh && cached && Date.now() - cached.at < 30_000) return cached.cfg;

    const base: PlatformAppConfig = {
      platform,
      appId: '',
      appSecret: '',
      hasSecret: false,
      authorizeUrl: '',
      tokenUrl: '',
      refreshUrl: '',
      publishUrl: '',
      uploadUrl: '',
      userInfoUrl: '',
      statsUrl: '',
      redirectUri: `${this.redirectBase()}/api/accounts/oauth/callback`,
      scope: '',
      apiMode: 'oauth',
      updatedAt: null,
      ...(this.defaults[platform] || {}),
    };

    // 环境变量覆盖
    base.appId = this.env(platform, 'APP_ID') || base.appId;
    base.appSecret = this.env(platform, 'APP_SECRET') || base.appSecret;
    base.redirectUri = this.env(platform, 'REDIRECT_URI') || base.redirectUri;
    base.refreshUrl = this.env(platform, 'REFRESH_URL') || base.refreshUrl;
    base.publishUrl = this.env(platform, 'PUBLISH_URL') || base.publishUrl;
    base.uploadUrl = this.env(platform, 'UPLOAD_URL') || base.uploadUrl;
    base.statsUrl = this.env(platform, 'STATS_URL') || base.statsUrl;
    base.userInfoUrl = this.env(platform, 'USERINFO_URL') || base.userInfoUrl;

    // 数据库覆盖
    try {
      const row = await this.repo.findOne({ where: { key: this.configKey(platform) } });
      if (row) {
        let saved: any = {};
        try {
          saved = JSON.parse(row.value);
        } catch {
          saved = {};
        }
        for (const key of ['appId', 'redirectUri', 'authorizeUrl', 'tokenUrl', 'refreshUrl', 'publishUrl', 'uploadUrl', 'userInfoUrl', 'statsUrl', 'scope', 'apiMode'] as const) {
          if (saved[key]) (base as any)[key] = saved[key];
        }
        if (saved.appSecret) base.appSecret = this.crypto.decrypt(String(saved.appSecret));
        base.updatedAt = (row as any).updatedAt || (row as any).createdAt || null;
      }
    } catch (err: any) {
      // 配置表不可用时不阻塞发布流程，按环境变量 / 默认值继续
      this.logger.warn(`读取平台配置失败（${platform}）：${err?.message || err}`);
    }

    base.hasSecret = !!base.appSecret;
    this.cache.set(platform, { at: Date.now(), cfg: base });
    return base;
  }

  /** 保存配置（appSecret 加密落库；传空表示保持原值） */
  async save(
    platform: string,
    dto: Partial<PlatformAppConfig> & { appSecret?: string },
  ): Promise<PlatformAppView> {
    const key = this.configKey(platform);
    const row = await this.repo.findOne({ where: { key } });
    let saved: any = {};
    if (row) {
      try {
        saved = JSON.parse(row.value);
      } catch {
        saved = {};
      }
    }
    const fields = ['appId', 'redirectUri', 'authorizeUrl', 'tokenUrl', 'refreshUrl', 'publishUrl', 'uploadUrl', 'userInfoUrl', 'statsUrl', 'scope', 'apiMode'] as const;
    for (const f of fields) {
      if (dto[f] !== undefined) saved[f] = dto[f];
    }
    // appId 在接口里是脱敏的（含 ****），前端未改动时会回传掩码，这里直接忽略
    if (saved.appId && String(saved.appId).includes('****')) delete saved.appId;
    if (dto.appSecret) saved.appSecret = this.crypto.encrypt(dto.appSecret);
    if (row) {
      row.value = JSON.stringify(saved);
      row.description = `${platform} 开放平台应用配置`;
    }
    await this.repo.save(row || this.repo.create({ key, value: JSON.stringify(saved), description: `${platform} 开放平台应用配置` }));
    this.cache.delete(platform);
    const cfg = await this.get(platform, { fresh: true });
    return this.toView(cfg);
  }

  /** 对外视图（脱敏） */
  toView(cfg: PlatformAppConfig): PlatformAppView {
    const { appSecret, ...rest } = cfg;
    void appSecret;
    return {
      ...rest,
      appId: cfg.appId ? `${cfg.appId.slice(0, 4)}****${cfg.appId.slice(-4)}` : '',
      configured: !!cfg.appId && !!cfg.appSecret,
    };
  }

  /** 列表（平台配置页用） */
  async list(platforms: string[]): Promise<PlatformAppView[]> {
    const out: PlatformAppView[] = [];
    for (const p of platforms) out.push(this.toView(await this.get(p)));
    return out;
  }
}
