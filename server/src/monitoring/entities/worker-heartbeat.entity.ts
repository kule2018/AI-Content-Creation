import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * Worker 心跳。
 * 每个 Worker 进程启动时注册一行，之后每 15s 更新 lastSeenAt；
 * 超过 60s 未更新视为离线。据此可观测「Worker 是否存活、有几个实例在处理任务」。
 */
@Entity('worker_heartbeats')
export class WorkerHeartbeat {
  @PrimaryGeneratedColumn()
  id: number;

  /** Worker 实例 ID（进程内生成，重启即新） */
  @Index({ unique: true })
  @Column({ length: 64 })
  workerId: string;

  @Column({ length: 128, nullable: true })
  hostname: string;

  @Column({ nullable: true })
  pid: number;

  @Column({ length: 64, nullable: true })
  queueName: string;

  @Column({ type: 'int', default: 1 })
  concurrency: number;

  /** online / offline */
  @Index()
  @Column({ length: 16, default: 'online' })
  status: string;

  @Column({ type: 'int', default: 0 })
  processed: number;

  @Column({ type: 'int', default: 0 })
  failed: number;

  @Index()
  @Column({ type: 'datetime' })
  lastSeenAt: Date;

  @Column({ type: 'datetime' })
  startedAt: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
