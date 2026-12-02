import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * 风控阈值配置（运营可在线调整，不向业务开放绕过开关）。
 * key 固定的几种：
 *  - publishFailureRate   发布失败率阈值（%）
 *  - rateLimitTriggerPct  限流触发率阈值（%）
 *  - loginExpiryWarnDays  登录态到期预警天数
 *  - dailyCommentCap      单账号日评论上限（备用）
 *  - dailyDmCap           单账号日私信上限（备用）
 */
@Entity('compliance_rules')
export class ComplianceRule {
  @PrimaryGeneratedColumn()
  id: number;

  @Index({ unique: true })
  @Column({ length: 64 })
  key: string;

  @Column({ length: 128 })
  name: string;

  @Column({ type: 'float', default: 0 })
  threshold: number;

  /** percent / count / days */
  @Column({ length: 16, default: 'percent' })
  unit: string;

  @Column({ default: true })
  enabled: boolean;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
