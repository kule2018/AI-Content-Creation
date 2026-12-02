import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * 矩阵账号：分发与获客的资产底座。
 * credentialEncrypted 存放 API 凭证 / Cookie 会话（AES-256-GCM 加密），永不出库；
 * proxyConfig 与 fingerprint 实现「一号一环境」，降低多账号关联风险；
 * healthScore 由失败率、限流次数、登录态有效期综合算出（见 AccountsService.calcHealth）。
 */
@Entity('accounts')
export class Account {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ nullable: true })
  teamId: number;

  /** douyin / xiaohongshu / bilibili / kuaishou / wechat / weibo / other */
  @Index()
  @Column({ length: 32 })
  platform: string;

  /** 团队内部可见的账号名 */
  @Column({ length: 128 })
  accountName: string;

  /** 平台侧账号 ID / 主页 ID */
  @Column({ length: 128, nullable: true })
  accountUid: string;

  /** api：接口凭证；cookie：浏览器会话；oauth：授权令牌 */
  @Column({ length: 16, default: 'api' })
  authType: string;

  /** 加密后的凭证（不回显明文或密文） */
  @Column({ type: 'text', nullable: true })
  credentialEncrypted: string;

  /** 代理配置 JSON：{ host, port, username, password, protocol } */
  @Column({ type: 'text', nullable: true })
  proxyConfig: string;

  /** 浏览器指纹配置 JSON：{ userAgent, timezone, locale, screen, webglVendor } */
  @Column({ type: 'text', nullable: true })
  fingerprint: string;

  /** active / disabled / expired */
  @Index()
  @Column({ length: 16, default: 'active' })
  status: string;

  /** 健康分 0~100 */
  @Column({ type: 'int', default: 100 })
  healthScore: number;

  /** 登录态（Cookie / Token）到期时间 */
  @Column({ type: 'datetime', nullable: true })
  loginExpiresAt: Date;

  @Column({ type: 'datetime', nullable: true })
  lastPublishAt: Date;

  @Column({ type: 'int', default: 0 })
  publishSuccess: number;

  @Column({ type: 'int', default: 0 })
  publishFailed: number;

  /** 近期触发限流次数 */
  @Column({ type: 'int', default: 0 })
  rateLimitCount: number;

  @Column({ type: 'text', nullable: true })
  lastError: string;

  @Column({ length: 255, nullable: true })
  remark: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
