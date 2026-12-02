import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * 自定义平台（手动接入更多平台）。
 *
 * 内置平台（小红书 / 抖音 / B站 / 快手 / 视频号 / 公众号）由代码实现发布器；
 * 本表承载「无需改代码」即可接入的通用平台：管理员在「平台配置」页填写平台标识、
 * 能力矩阵与发布接口地址后，后端会用 GenericPublisher 动态注册到发布器注册表，
 * 发布任务即可把账号指向该平台。
 */
@Entity('custom_platforms')
export class CustomPlatform {
  @PrimaryGeneratedColumn()
  id: number;

  /** 平台标识，与 accounts.platform / publish_tasks.platform 一致（小写字母/数字/下划线） */
  @Index({ unique: true })
  @Column({ length: 32 })
  code: string;

  @Column({ length: 64 })
  label: string;

  /** 是否支持 API 直接发布 */
  @Column({ type: 'boolean', default: false })
  apiPublish: boolean;

  /** 无 API 时回退 RPA / Cookie 会话 */
  @Column({ type: 'boolean', default: true })
  rpaFallback: boolean;

  /** 是否支持评论采集 */
  @Column({ type: 'boolean', default: false })
  commentIngest: boolean;

  /** 是否支持私信收件 */
  @Column({ type: 'boolean', default: false })
  dmInbox: boolean;

  /** 是否支持限流可控 */
  @Column({ type: 'boolean', default: true })
  rateLimitSupported: boolean;

  /** connected=已接入可运行 / stub=接口已接但演示实现 / planned=规划中 */
  @Column({ length: 16, default: 'stub' })
  status: string;

  @Column({ type: 'text', nullable: true })
  note: string | null;

  /** 真实发布接口地址（留空则走演示发布）；GenericPublisher 会 POST 该地址 */
  @Column({ length: 255, nullable: true })
  apiBase: string | null;

  /** 鉴权方式：cookie / api / oauth */
  @Column({ length: 16, default: 'cookie' })
  authType: string;

  /** 开放平台应用 ID（部分平台发布需在 query 带 client_id） */
  @Column({ length: 128, nullable: true })
  appId: string | null;

  /** 开放平台应用密钥（AES 加密存储；留空则不修改） */
  @Column({ type: 'text', nullable: true })
  appSecret: string | null;

  /** 授权地址（OAuth 授权页） */
  @Column({ length: 255, nullable: true })
  authorizeUrl: string | null;

  /** 令牌地址（换取 access_token） */
  @Column({ length: 255, nullable: true })
  tokenUrl: string | null;

  /** 刷新令牌地址（与令牌地址不同时填写） */
  @Column({ length: 255, nullable: true })
  refreshUrl: string | null;

  /** 素材上传接口（图片/视频发布前先上传拿 media_id） */
  @Column({ length: 255, nullable: true })
  uploadUrl: string | null;

  /** 数据接口地址（内容发布后的阅读 / 互动数据回填） */
  @Column({ length: 255, nullable: true })
  statsUrl: string | null;

  /** 账号信息接口（用于登录态校验） */
  @Column({ length: 255, nullable: true })
  userInfoUrl: string | null;

  /** 回调地址（OAuth 用） */
  @Column({ length: 255, nullable: true })
  redirectUri: string | null;

  /** 授权范围 */
  @Column({ length: 255, nullable: true })
  scope: string | null;

  /** 评论拉取接口：返回 { items: [...] } 或数组，字段见 PlatformIngestService 映射 */
  @Column({ length: 255, nullable: true })
  commentFeedUrl: string | null;

  /** 私信拉取接口：返回会话数组 */
  @Column({ length: 255, nullable: true })
  dmFeedUrl: string | null;

  /** 启用后才会注册进发布器注册表（可发布） */
  @Column({ type: 'boolean', default: true })
  enabled: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
