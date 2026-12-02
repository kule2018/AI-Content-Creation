import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * 已发布内容的数据快照（播放 / 阅读 / 互动）。
 *
 * 一个任务对应一条最新快照（taskId 唯一），每次回填覆盖更新：
 *  - 不保留历史的原因：复盘看的是「当前累计数据」，历史趋势由审计与日志承担；
 *  - 需要趋势时再增加 metric_snapshots 表，接口契约不变。
 */
@Entity('publish_metrics')
export class PublishMetric {
  @PrimaryGeneratedColumn()
  id: number;

  @Index({ unique: true })
  @Column()
  taskId: number;

  @Index()
  @Column({ nullable: true })
  teamId: number;

  @Index()
  @Column({ nullable: true })
  contentId: number;

  @Index()
  @Column()
  accountId: number;

  @Index()
  @Column({ length: 32 })
  platform: string;

  @Index()
  @Column({ length: 128, nullable: true })
  platformPostId: string;

  @Column({ type: 'int', default: 0 })
  views: number;

  @Column({ type: 'int', default: 0 })
  likes: number;

  @Column({ type: 'int', default: 0 })
  comments: number;

  @Column({ type: 'int', default: 0 })
  shares: number;

  @Column({ type: 'int', default: 0 })
  collects: number;

  @Column({ type: 'int', default: 0 })
  followers: number;

  /** 平台原始响应（截断 4000 字符，排障用） */
  @Column({ type: 'text', nullable: true })
  raw: string;

  /** 最近一次成功回填时间 */
  @Index()
  @Column({ type: 'datetime', nullable: true })
  fetchedAt: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
