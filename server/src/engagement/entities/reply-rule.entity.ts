import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * 话术与规则。
 *  - variants：同一意图维护 3~5 个话术变体，回复时随机取用，降低重复度；
 *  - autoReply：是否允许自动回复（高风险意图强制为人工复核）；
 *  - frequency：账号级频率上限 { dayComment, dayDm, hourTouch }，分平台单独设置。
 *
 * 合规约束：本表不提供任何「绕过平台风控」的配置项，
 * 频率上限只能调低不能关闭，敏感词命中一律转人工。
 */
@Entity('engagement_rules')
export class ReplyRule {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ nullable: true })
  teamId: number;

  @Index()
  @Column({ length: 32 })
  intent: string;

  /** 平台，* 表示通用 */
  @Column({ length: 32, default: '*' })
  platform: string;

  /** 话术变体 JSON 数组 */
  @Column({ type: 'text' })
  variants: string;

  @Column({ default: false })
  autoReply: boolean;

  /** 频率上限 JSON：{ dayComment, dayDm, hourTouch } */
  @Column({ type: 'text', nullable: true })
  frequency: string;

  @Column({ default: true })
  enabled: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
