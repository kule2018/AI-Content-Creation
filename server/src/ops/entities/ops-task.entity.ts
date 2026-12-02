import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * 内容生产协作任务。
 *
 * 系统里已有「内容 / 发布任务 / 定时任务」，但缺少「谁在什么时候做什么」这一层：
 * 本实体把选题 → 创作 → 审核 → 发布的生产过程拆成可指派、可跟踪、有截止日期的协作任务。
 * 与 publish_tasks 完全独立：这里是人做事的工单，那里是机器执行的发布队列。
 */
@Entity('ops_tasks')
export class OpsTask {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ nullable: true })
  teamId: number;

  @Column({ length: 200 })
  title: string;

  @Column({ type: 'text', nullable: true })
  description: string;

  /** topic / content / review / publish / custom */
  @Index()
  @Column({ length: 24, default: 'custom' })
  type: string;

  /** todo / doing / review / done */
  @Index()
  @Column({ length: 16, default: 'todo' })
  status: string;

  /** low / medium / high */
  @Column({ length: 8, default: 'medium' })
  priority: string;

  @Index()
  @Column({ nullable: true })
  assigneeId: number;

  @Column({ length: 64, nullable: true })
  assigneeName: string;

  @Index()
  @Column({ type: 'datetime', nullable: true })
  dueAt: Date;

  /** content / topic / goal（AI 拆解）/ 空 */
  @Column({ length: 16, nullable: true })
  sourceType: string;

  @Column({ nullable: true })
  sourceId: number;

  /** 来源快照，避免来源被删后任务失去上下文 */
  @Column({ length: 200, nullable: true })
  sourceTitle: string;

  @Column({ length: 64, nullable: true })
  createdBy: string;

  @Column({ type: 'datetime', nullable: true })
  completedAt: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
