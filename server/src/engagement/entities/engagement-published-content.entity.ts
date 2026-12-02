import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * 发布即获客：内容发布成功后登记一条「已发布内容」记录，作为后续评论 / 私信 / 线索的归因中枢。
 * 采集评论（sourceContentId）与会话（sourceContentId）可自然归属到本条；
 * leadCount 由线索归因累加，支撑「内容 → 获客」看板。
 */
@Entity('engagement_published_content')
@Index('UQ_engagement_published_content', ['contentId', 'accountId', 'platform'], { unique: true })
export class EngagementPublishedContent {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ nullable: true })
  teamId: number;

  @Index()
  @Column()
  contentId: number;

  @Column({ nullable: true })
  accountId: number;

  @Column({ length: 32 })
  platform: string;

  @Column({ nullable: true })
  publishedTaskId: number;

  @Column({ type: 'datetime', nullable: true })
  publishedAt: Date;

  /** active / archived */
  @Column({ length: 16, default: 'active' })
  status: string;

  @Column({ type: 'int', default: 0 })
  leadCount: number;

  /** AI 获客潜力评分 0-100（发布即获客智能化） */
  @Column({ type: 'int', nullable: true })
  aiPotential: number;

  /** AI 获客潜力理由 */
  @Column({ type: 'text', nullable: true })
  aiReason: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
