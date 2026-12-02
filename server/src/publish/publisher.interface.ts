/** 素材二进制（multipart 上传类平台用：抖音 / 小红书 / B 站等均为二进制直传） */
export interface PublishAssetFile {
  key: string;
  name: string;
  mimeType: string;
  data: Buffer;
  /** image / video / audio */
  type: string;
}

/** 发布入参：任务侧数据 + 账号凭证（解密后由服务层传入，发布器不碰数据库） */
export interface PublishPayload {
  taskId: number;
  title: string;
  body: string;
  /** 素材存储键 / 素材 ID 列表（内部键，发布前由服务层解析为可拉取 URL） */
  assetKeys: string[];
  /** 平台可拉取的素材 URL 列表（服务层解析 assetKeys 得到，优先于 assetKeys 传给平台） */
  assetUrls?: string[];
  /**
   * 素材二进制列表：仅当发布器声明 uploadMode='multipart' 时由服务层填充。
   * 好处是容器内不必通过公网 URL 回环拉自己（内网/离线环境也能上传）。
   */
  assetFiles?: PublishAssetFile[];
  /** 平台账号标识 */
  accountUid?: string;
}

/** 账号凭证（由 AccountsService 解密后传入） */
export interface PublisherAccount {
  accountId: number;
  platform: string;
  accountName: string;
  accountUid?: string;
  authType: string;
  credential: string;
}

export interface PublishResult {
  ok: boolean;
  /** 平台侧内容 ID */
  platformPostId?: string;
  /** 失败错误码：AUTH_MISSING / CONTENT_EMPTY / RATE_LIMITED / PLATFORM_ERROR / APP_NOT_CONFIGURED */
  errorCode?: string;
  message?: string;
}

/** 平台素材上传结果（发布前把图片/视频二进制上传到平台，拿到 media_id） */
export interface MediaUploadResult {
  ok: boolean;
  /** 平台素材 ID（video_id / photo_id / media_id 等） */
  mediaId?: string;
  message?: string;
  errorCode?: string;
}

/** 内容数据回填结果（播放 / 阅读 / 互动） */
export interface PlatformMetrics {
  ok: boolean;
  platformPostId?: string;
  views?: number;
  likes?: number;
  comments?: number;
  shares?: number;
  collects?: number;
  followers?: number;
  /** 平台原始响应（排障用，落库时截断） */
  raw?: any;
  errorCode?: string;
  message?: string;
}

/**
 * 平台发布器统一接口。
 *
 * 新增平台的实现步骤：
 *   1) 继承 BasePublisher（凭证校验 / 错误码 / 错误映射 / 超时已内置），只写平台差异；
 *   2) 在 PublisherRegistry 里注册；
 * 调度层、队列层、前端均无需改动。
 *
 * 约定：**不返回假的发布成功**。未配置开放平台接口时返回 APP_NOT_CONFIGURED，
 * 由调度层把任务转入人工处理，避免「看起来发了、其实没发」。
 */
export interface PlatformPublisher {
  /** 平台标识，与 accounts.platform 一致 */
  readonly platform: string;

  /**
   * 素材上传方式：
   *  - json：默认，POST JSON `{url,type,name}` 到 uploadUrl（通用契约）；
   *  - multipart：平台要求二进制直传（抖音 / 小红书 / B 站 / 快手 / 微信 / 微博），
   *    服务层会按此标记把素材二进制塞进 PublishPayload.assetFiles。
   */
  readonly uploadMode?: 'json' | 'multipart';

  /** 校验凭证是否可用（登录态是否失效） */
  authenticate(account: PublisherAccount): Promise<{ ok: boolean; message?: string }>;

  /** 执行发布 */
  publish(payload: PublishPayload, account: PublisherAccount): Promise<PublishResult>;

  /** 健康检查（供账号健康度看板调用） */
  healthCheck(account: PublisherAccount): Promise<{ ok: boolean; message?: string }>;

  /** 拉取已发布内容的数据（数据回填）；平台未配置数据接口时返回 NOT_SUPPORTED */
  fetchStats(account: PublisherAccount, platformPostId: string): Promise<PlatformMetrics>;

  /**
   * 上传素材到平台，返回平台 media_id（图片/视频「上传素材 → 创建内容」两步发布的第一步）。
   * 平台未实现或未配置上传接口时返回 NOT_SUPPORTED，由调度层决定是否转人工。
   */
  uploadAsset?(
    payload: {
      assetUrl: string;
      type: string;
      name?: string;
      /** 素材二进制（multipart 平台由服务层直读存储后注入，避免公网回环） */
      file?: { data: Buffer; mimeType: string; name: string };
    },
    account: PublisherAccount,
  ): Promise<MediaUploadResult>;
}
