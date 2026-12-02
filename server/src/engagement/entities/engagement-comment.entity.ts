import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * 评论（采集 → 理解 → 决策 → 执行 → 反馈 五层闭环的载体）。
 * intent：咨询 / 售后 / 投诉 / 夸赞 / 恶意 / 竞品
 * riskLevel：low / medium / high（high 直接熔断，禁止自动回复）
 * decision：auto_reply 可自动回复 / review 需人工复核 / forbidden 禁止回复
 */
@Entity('engagement_comments')
@Index('UQ_engagement_comments_platform', ['platformCommentId', 'accountId'], { unique: true })
export class EngagementComment {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ nullable: true })
  teamId: number;

  @Index()
  @Column()
  accountId: number;

  @Column({ length: 32 })
  platform: string;

  /** 平台侧评论 ID，防重复采集 */
  @Column({ length: 128, nullable: true })
  platformCommentId: string;

  @Column({ type: 'text' })
  contentText: string;

  @Column({ length: 128, nullable: true })
  authorName: string;

  /** 来源内容 ID（归因链的一环） */
  @Column({ nullable: true })
  sourceContentId: number;

  @Index()
  @Column({ length: 32, nullable: true })
  intent: string;

  @Index()
  @Column({ length: 16, default: 'low' })
  riskLevel: string;

  @Index()
  @Column({ length: 16, default: 'review' })
  decision: string;

  /** 命中的风控规则，便于复盘 */
  @Column({ length: 255, nullable: true })
  hitRule: string;

  @Column({ default: false })
  replied: boolean;

  @Column({ type: 'text', nullable: true })
  replyText: string;

  /** 本次回复使用的话术规则 ID（A/B 效果回流） */
  @Index()
  @Column({ nullable: true })
  replyRuleId: number;

  /** 本次回复使用的话术变体下标（对应 reply-rule.variants 数组） */
  @Column({ type: 'int', nullable: true })
  replyVariantIndex: number;

  @Column({ type: 'datetime', nullable: true })
  repliedAt: Date;

  /** 是否已转为人工处理（熔断后） */
  @Column({ default: false })
  escalated: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
