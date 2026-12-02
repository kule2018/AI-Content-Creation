import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * OAuth 授权态（一次性，10 分钟有效）。
 *
 * 为什么落库而不是放内存：
 *  - 多实例部署时，发起授权的实例与接收回调的实例可能不是同一台；
 *  - 回调参数里的 state 必须能防重放（used 标记）与防篡改（随机 32 字节）。
 * codeVerifier 用于 PKCE（S256），平台回调校验后即可完成换取令牌。
 */
@Entity('oauth_states')
export class OAuthState {
  @PrimaryGeneratedColumn()
  id: number;

  @Index({ unique: true })
  @Column({ length: 64 })
  state: string;

  @Index()
  @Column()
  accountId: number;

  @Column({ length: 32 })
  platform: string;

  /** PKCE code_verifier（明文即可，短时效且一次性） */
  @Column({ length: 128, nullable: true })
  codeVerifier: string;

  @Column({ length: 255, nullable: true })
  redirectUri: string;

  @Column({ type: 'datetime' })
  expiresAt: Date;

  @Index()
  @Column({ type: 'boolean', default: false })
  used: boolean;

  @CreateDateColumn()
  createdAt: Date;
}
