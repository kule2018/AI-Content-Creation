import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * 私信会话（统一收件箱）。
 * 聚合各平台私信会话，支持分配 / 转接；留资只使用平台官方留资能力，
 * 不在私信中直接发送联系方式（由合规检查拦截）。
 */
@Entity('engagement_sessions')
export class EngagementSession {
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

  @Column({ length: 128, nullable: true })
  platformUserId: string;

  @Column({ length: 128, nullable: true })
  userNick: string;

  /** open 进行中 / pending 待跟进 / closed 已结束 */
  @Index()
  @Column({ length: 16, default: 'open' })
  status: string;

  @Column({ nullable: true })
  assignedTo: number;

  @Column({ length: 64, nullable: true })
  assignedName: string;

  @Column({ default: 0 })
  unread: number;

  /** 归因：来源评论 / 内容 */
  @Column({ nullable: true })
  sourceCommentId: number;

  @Column({ nullable: true })
  sourceContentId: number;

  @Column({ type: 'datetime', nullable: true })
  lastMessageAt: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
