import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * AI 生成任务（视频 / 文本）。
 * 与 BullMQ 的队列 job 通过 queueJobId 关联；完成后把产物写入素材中心（resultAssetId），
 * 保证「生成结果不被后处理丢弃」。
 */
@Entity('generation_tasks')
export class GenerationTask {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ nullable: true })
  teamId: number;

  /** video / text */
  @Index()
  @Column({ length: 16, default: 'text' })
  type: string;

  @Column({ nullable: true })
  modelId: number;

  @Column({ length: 128, nullable: true })
  modelKey: string;

  @Column({ type: 'text' })
  prompt: string;

  /** 采样参数 JSON */
  @Column({ type: 'text', nullable: true })
  params: string;

  /** pending / running / completed / failed */
  @Index()
  @Column({ length: 16, default: 'pending' })
  status: string;

  @Column({ type: 'int', default: 0 })
  progress: number;

  /** 生成结果（文本正文或视频元信息 JSON） */
  @Column({ type: 'text', nullable: true })
  result: string;

  @Column({ nullable: true })
  resultAssetId: number;

  @Column({ nullable: true })
  contentId: number;

  @Column({ type: 'text', nullable: true })
  errorMessage: string;

  @Column({ length: 64, nullable: true })
  queueJobId: string;

  @Column({ length: 64, nullable: true })
  createdBy: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
