import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * 开放 API 密钥。明文仅在创建时返回一次；库内只存 sha256 哈希与展示前缀，不可逆。
 * scopes 为 JSON 数组，如 ["content:read","content:write"]；为空/缺失时按最小可用处理。
 */
@Entity('api_keys')
export class ApiKey {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ nullable: true })
  teamId: number;

  @Column({ length: 64 })
  name: string;

  /** 展示前缀，如 aks_8f3a，便于用户识别 */
  @Column({ length: 64 })
  prefix: string;

  /** sha256(明文 key) */
  @Column({ type: 'text' })
  keyHash: string;

  /** JSON 数组：权限范围 */
  @Column({ type: 'text', nullable: true })
  scopes: string;

  /** active / revoked */
  @Column({ length: 16, default: 'active' })
  status: string;

  @Column({ length: 64, nullable: true })
  createdBy: string;

  @Column({ type: 'datetime', nullable: true })
  lastUsedAt: Date;

  @Column({ type: 'datetime', nullable: true })
  expiresAt: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
