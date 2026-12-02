import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** 私信消息（in 用户来信 / out 我方回复），全部留痕可追溯。 */
@Entity('engagement_messages')
export class EngagementMessage {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column()
  sessionId: number;

  /** in / out */
  @Column({ length: 8 })
  direction: string;

  @Column({ type: 'text' })
  content: string;

  /** 是否使用了平台官方留资卡（合规留资） */
  @Column({ default: false })
  usedLeadCard: boolean;

  @Column({ length: 64, nullable: true })
  createdBy: string;

  /** 被合规检查拦截的原因（如包含联系方式） */
  @Column({ length: 255, nullable: true })
  blockedReason: string;

  @Column({ default: false })
  blocked: boolean;

  @CreateDateColumn()
  createdAt: Date;
}
