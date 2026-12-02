import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * 发布任务。
 * 状态机：draft 草稿 → scheduled 已排期 → queued 队列中 → active 发布中
 *        → completed 成功 / failed 失败（可重试）→ manual 人工介入
 *        → cancelled 已取消
 * queueJobId 与队列里的 job 一一对应，取消任务时据此移除。
 */
@Entity('publish_tasks')
export class PublishTask {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ nullable: true })
  teamId: number;

  /** 关联内容（content 模块落地后回填；当前任务自带标题正文） */
  @Column({ nullable: true })
  contentId: number;

  @Index()
  @Column()
  accountId: number;

  @Index()
  @Column({ length: 32 })
  platform: string;

  /** 本任务使用的多平台差异化版本（平台 code）；NULL = 原稿分发，供数据复盘做版本归因 */
  @Index()
  @Column({ length: 32, nullable: true })
  variantPlatform: string;

  @Column({ length: 200 })
  title: string;

  @Column({ type: 'text' })
  body: string;

  /** 素材存储键（JSON 数组） */
  @Column({ type: 'text', nullable: true })
  assetKeys: string;

  /** 计划发布时间（含随机化后的最终时刻） */
  @Index()
  @Column({ type: 'datetime' })
  scheduledAt: Date;

  /** 实际执行时间 */
  @Column({ type: 'datetime', nullable: true })
  executedAt: Date;

  @Index()
  @Column({ length: 16, default: 'scheduled' })
  status: string;

  @Column({ length: 64, nullable: true })
  queueJobId: string;

  @Column({ type: 'int', default: 0 })
  retryCount: number;

  @Column({ type: 'int', default: 5 })
  maxRetry: number;

  @Column({ length: 32, nullable: true })
  errorCode: string;

  @Column({ type: 'text', nullable: true })
  errorMessage: string;

  @Column({ length: 128, nullable: true })
  platformPostId: string;

  @Column({ length: 64, nullable: true })
  createdBy: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
