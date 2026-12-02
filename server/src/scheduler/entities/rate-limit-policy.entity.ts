import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * 限流策略（精细化）。
 * scope：
 *  - platform：按平台维度统一配额（accountId 为空）
 *  - account ：按「平台 + 账号」维度配额（accountId 必填）
 * 生效优先级：账号级 > 平台级 > 内置默认。
 */
@Entity('rate_limit_policies')
export class RateLimitPolicy {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ length: 32 })
  platform: string;

  @Column({ nullable: true })
  accountId: number;

  /** platform / account */
  @Column({ length: 16, default: 'platform' })
  scope: string;

  /** 每分钟允许的请求数 */
  @Column({ type: 'int', default: 10 })
  limitPerMinute: number;

  @Column({ default: true })
  enabled: boolean;

  @Column({ length: 255, nullable: true })
  remark: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
