import { BadRequestException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PublisherRegistry } from '../publish/publishers/publisher.registry';
import { GenericPublisher } from '../publish/publishers/generic.publisher';
import { PlatformAppService } from '../common/platform-app.service';
import { CryptoService } from '../common/crypto.service';
import { CustomPlatform } from './entities/custom-platform.entity';

/** 平台能力矩阵（内置平台为配置型数据，自定义平台来自数据库） */
export interface PlatformCapability {
  platform: string;
  label: string;
  apiPublish: boolean;
  rpaFallback: boolean;
  commentIngest: boolean;
  dmInbox: boolean;
  rateLimitSupported: boolean;
  /** connected=已接入可运行 / stub=接口已接但为演示实现 / planned=规划中 */
  status: 'connected' | 'stub' | 'planned';
  note: string;
  /** 是否自定义平台（可编辑 / 删除） */
  custom: boolean;
  /** 是否启用（仅自定义平台有意义的运行时状态） */
  enabled?: boolean;
  /** 真实发布接口地址（仅自定义平台） */
  apiBase?: string | null;
  /** 鉴权方式（仅自定义平台） */
  authType?: string;
  /** 开放平台应用 ID（仅自定义平台） */
  appId?: string | null;
  /** 授权地址（OAuth） */
  authorizeUrl?: string | null;
  tokenUrl?: string | null;
  refreshUrl?: string | null;
  uploadUrl?: string | null;
  statsUrl?: string | null;
  userInfoUrl?: string | null;
  redirectUri?: string | null;
  scope?: string | null;
  /** 评论拉取接口（自定义平台） */
  commentFeedUrl?: string | null;
  /** 私信拉取接口（自定义平台） */
  dmFeedUrl?: string | null;
  /** 开放平台应用（appId + appSecret）是否已配置：未配置时发布会转人工 */
  configured?: boolean;
}

const BUILTIN: PlatformCapability[] = [
  {
    platform: 'douyin', label: '抖音', apiPublish: true, rpaFallback: true,
    commentIngest: true, dmInbox: true, rateLimitSupported: true, status: 'stub',
    note: '开放平台发布接口已接入（/api/douyin/v1/video/create），配置应用凭证后真实发布；未配置时任务转人工。', custom: false,
  },
  {
    platform: 'xiaohongshu', label: '小红书', apiPublish: true, rpaFallback: true,
    commentIngest: true, dmInbox: true, rateLimitSupported: true, status: 'stub',
    note: '发布接口未完全对外开放，需机构权限；配置后走真实接口，否则转人工（不做私有协议绕过）。', custom: false,
  },
  {
    platform: 'bilibili', label: 'B站', apiPublish: true, rpaFallback: true,
    commentIngest: true, dmInbox: false, rateLimitSupported: true, status: 'stub',
    note: '创作中心开放接口已接入，凭证走 OAuth；评论采集规划中，私信能力平台限制较强。', custom: false,
  },
  {
    platform: 'kuaishou', label: '快手', apiPublish: true, rpaFallback: true,
    commentIngest: true, dmInbox: true, rateLimitSupported: true, status: 'stub',
    note: '开放平台接口已接入；矩阵批量行为风控较强，建议使用时间随机化分散发布。', custom: false,
  },
  {
    platform: 'wechat', label: '微信 / 视频号', apiPublish: true, rpaFallback: true,
    commentIngest: false, dmInbox: false, rateLimitSupported: true, status: 'stub',
    note: '公众号素材发布接口已接入（access_token 参数鉴权），私信/评论受限。', custom: false,
  },
  {
    platform: 'weibo', label: '微博', apiPublish: true, rpaFallback: true,
    commentIngest: true, dmInbox: false, rateLimitSupported: true, status: 'stub',
    note: '微博开放平台 statuses/share 接口已接入，图文为主。', custom: false,
  },
  {
    platform: 'toutiao', label: '今日头条', apiPublish: true, rpaFallback: true,
    commentIngest: false, dmInbox: false, rateLimitSupported: true, status: 'stub',
    note: '今日头条开放平台接入骨架：在「平台配置 → 配置应用」填写授权/发布/素材/数据接口后即可真实发布；未配置时任务转人工。', custom: false,
  },
  {
    platform: 'zhihu', label: '知乎', apiPublish: true, rpaFallback: true,
    commentIngest: false, dmInbox: false, rateLimitSupported: true, status: 'stub',
    note: '知乎无官方内容发布 API：走 Cookie 会话 + 自建 RPA/自动化服务，在「配置应用」填写 publishUrl/statsUrl 后即可发布；未配置时任务转人工。', custom: false,
  },
];

/** 内置平台标识（平台配置 / OAuth 授权共用） */
export const BUILTIN_PLATFORM_CODES = BUILTIN.map((c) => c.platform);

const BUILTIN_CODES = new Set(BUILTIN.map((c) => c.platform));
const CODE_RE = /^[a-z][a-z0-9_]{1,31}$/;

/**
 * 平台配置（发布器注册表视图 + 自定义平台管理）。
 * 已接入的平台以 PublisherRegistry 为准；自定义平台落库后动态注册通用发布器，
 * 发布任务即可把账号指向新平台，无需改代码。
 */
@Injectable()
export class PlatformsService implements OnModuleInit {
  constructor(
    private readonly registry: PublisherRegistry,
    private readonly apps: PlatformAppService,
    private readonly crypto: CryptoService,
    @InjectRepository(CustomPlatform) private readonly repo: Repository<CustomPlatform>,
  ) {}

  /** 启动时把已启用的自定义平台注册进发布器注册表 */
  async onModuleInit(): Promise<void> {
    try {
      const rows = await this.repo.find();
      for (const row of rows) {
        if (BUILTIN_CODES.has(row.code)) continue; // 内置平台发布器由代码注册，避免被通用发布器覆盖
        this.syncPublisher(row);
      }
    } catch {
      /* 表尚未就绪时忽略，等下次 CRUD 再同步 */
    }
  }

  private syncPublisher(row: CustomPlatform): void {
    if (BUILTIN_CODES.has(row.code)) return; // 内置平台不归通用发布器管理
    if (row.enabled) {
      this.registry.register(
        new GenericPublisher({
          code: row.code,
          label: row.label,
          apiBase: row.apiBase,
          authType: row.authType,
          appId: row.appId,
          appSecret: row.appSecret ? this.crypto.decrypt(row.appSecret) : null,
          authorizeUrl: row.authorizeUrl,
          tokenUrl: row.tokenUrl,
          uploadUrl: row.uploadUrl,
          statsUrl: row.statsUrl,
          redirectUri: row.redirectUri,
          scope: row.scope,
        }),
      );
    } else {
      this.registry.unregister(row.code);
    }
  }

  private toCapability(r: CustomPlatform, registered: boolean): PlatformCapability {
    return {
      platform: r.code,
      label: r.label,
      apiPublish: r.apiPublish,
      rpaFallback: r.rpaFallback,
      commentIngest: r.commentIngest,
      dmInbox: r.dmInbox,
      rateLimitSupported: r.rateLimitSupported,
      status: (r.enabled && registered ? (r.apiBase ? 'connected' : 'stub') : 'planned') as PlatformCapability['status'],
      note: r.note || (r.apiBase ? `自定义平台，发布接口：${r.apiBase}` : '自定义平台尚未配置发布接口'),
      custom: true,
      enabled: r.enabled,
      apiBase: r.apiBase,
      authType: r.authType,
      configured: !!(r.apiBase || r.appId),
      appId: r.appId,
      authorizeUrl: r.authorizeUrl,
      tokenUrl: r.tokenUrl,
      refreshUrl: r.refreshUrl,
      uploadUrl: r.uploadUrl,
      statsUrl: r.statsUrl,
      userInfoUrl: r.userInfoUrl,
      redirectUri: r.redirectUri,
      scope: r.scope,
      commentFeedUrl: r.commentFeedUrl,
      dmFeedUrl: r.dmFeedUrl,
    };
  }

  /**
   * 平台能力矩阵。
   * 状态不再用「演示实现」硬编码：只有 appId + appSecret 都配置了才算 connected，
   * 否则是 stub（接口已接入但不可真实发布），前端据此提示用户去配置。
   */
  async list(): Promise<{ registered: string[]; capabilities: PlatformCapability[]; custom: PlatformCapability[] }> {
    const registered = this.registry.list();
    const apps = await this.apps.list(BUILTIN_PLATFORM_CODES);
    const appMap = new Map(apps.map((a) => [a.platform, a]));
    const builtins = BUILTIN.map<PlatformCapability>((c) => {
      const configured = !!appMap.get(c.platform)?.configured;
      return {
        ...c,
        configured,
        status: registered.includes(c.platform) ? (configured ? 'connected' : 'stub') : c.status,
        note: configured ? c.note : `${c.note}（开放平台应用未配置，发布会转人工）`,
      };
    });
    const rows = await this.repo.find({ order: { createdAt: 'DESC' } });
    const customs = rows
      .filter((r) => !BUILTIN_CODES.has(r.code)) // 内置平台以 BUILTIN 为准，避免历史自定义行重复展示
      .map((r) => this.toCapability(r, registered.includes(r.code)));
    return { registered, capabilities: [...builtins, ...customs], custom: customs };
  }

  async create(dto: any): Promise<PlatformCapability> {
    const code = String(dto?.code || '').trim().toLowerCase();
    const label = String(dto?.label || '').trim();
    if (!CODE_RE.test(code)) {
      throw new BadRequestException('平台标识需为 2-32 位小写字母/数字/下划线，且以字母开头');
    }
    if (!label) throw new BadRequestException('平台名称不能为空');
    if (BUILTIN_CODES.has(code)) throw new BadRequestException(`「${code}」是内置平台，无需重复添加`);
    if (await this.repo.findOne({ where: { code } })) {
      throw new BadRequestException(`平台标识「${code}」已存在`);
    }

    const row = this.repo.create({
      code,
      label,
      apiPublish: !!dto?.apiPublish,
      rpaFallback: dto?.rpaFallback !== false,
      commentIngest: !!dto?.commentIngest,
      dmInbox: !!dto?.dmInbox,
      rateLimitSupported: dto?.rateLimitSupported !== false,
      status: dto?.status || 'stub',
      note: dto?.note ? String(dto.note) : null,
      apiBase: dto?.apiBase ? String(dto.apiBase).trim() : null,
      authType: dto?.authType || 'cookie',
      appId: dto?.appId ? String(dto.appId).trim() : null,
      appSecret: dto?.appSecret ? this.crypto.encrypt(String(dto.appSecret)) : null,
      authorizeUrl: dto?.authorizeUrl ? String(dto.authorizeUrl).trim() : null,
      tokenUrl: dto?.tokenUrl ? String(dto.tokenUrl).trim() : null,
      refreshUrl: dto?.refreshUrl ? String(dto.refreshUrl).trim() : null,
      uploadUrl: dto?.uploadUrl ? String(dto.uploadUrl).trim() : null,
      statsUrl: dto?.statsUrl ? String(dto.statsUrl).trim() : null,
      userInfoUrl: dto?.userInfoUrl ? String(dto.userInfoUrl).trim() : null,
      redirectUri: dto?.redirectUri ? String(dto.redirectUri).trim() : null,
      scope: dto?.scope ? String(dto.scope).trim() : null,
      commentFeedUrl: dto?.commentFeedUrl ? String(dto.commentFeedUrl).trim() : null,
      dmFeedUrl: dto?.dmFeedUrl ? String(dto.dmFeedUrl).trim() : null,
      enabled: dto?.enabled !== false,
    });
    const saved = await this.repo.save(row);
    this.syncPublisher(saved);
    return this.toCapability(saved, this.registry.has(saved.code));
  }

  async update(code: string, dto: any): Promise<PlatformCapability> {
    if (BUILTIN_CODES.has(code)) throw new BadRequestException('内置平台不可编辑');
    const row = await this.repo.findOne({ where: { code } });
    if (!row) throw new NotFoundException('自定义平台不存在');

    if (dto?.label !== undefined) {
      const label = String(dto.label).trim();
      if (label) row.label = label;
    }
    const boolKeys: (keyof CustomPlatform)[] = [
      'apiPublish', 'rpaFallback', 'commentIngest', 'dmInbox', 'rateLimitSupported', 'enabled',
    ];
    for (const k of boolKeys) {
      if (dto?.[k] !== undefined) (row as any)[k] = !!dto[k];
    }
    if (dto?.status !== undefined) row.status = dto.status;
    // 字符串配置字段：提供非空则更新，空串则清空
    const strKeys: (keyof CustomPlatform)[] = [
      'note', 'apiBase', 'authType', 'appId', 'authorizeUrl', 'tokenUrl', 'refreshUrl',
      'uploadUrl', 'statsUrl', 'userInfoUrl', 'redirectUri', 'scope', 'commentFeedUrl', 'dmFeedUrl',
    ];
    for (const k of strKeys) {
      if (dto?.[k] !== undefined) (row as any)[k] = dto[k] ? String(dto[k]).trim() : null;
    }
    // appSecret：仅当提供非空新值才加密覆盖，空值保持原密文
    if (dto?.appSecret !== undefined && dto.appSecret) {
      row.appSecret = this.crypto.encrypt(String(dto.appSecret));
    }

    const saved = await this.repo.save(row);
    this.syncPublisher(saved);
    return this.toCapability(saved, this.registry.has(saved.code));
  }

  async remove(code: string): Promise<{ code: string }> {
    if (BUILTIN_CODES.has(code)) throw new BadRequestException('内置平台不可删除');
    const row = await this.repo.findOne({ where: { code } });
    if (!row) throw new NotFoundException('自定义平台不存在');
    await this.repo.delete(row.id);
    this.registry.unregister(code);
    return { code };
  }
}
