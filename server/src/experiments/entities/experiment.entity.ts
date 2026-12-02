import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * A/B 实验。
 *
 * 通过 key 标识业务实验（如 cta_button），变体挂在 experiment_variants，
 * 运行时按「稳定哈希 + 流量占比」把 entityId（内容/用户）分流到固定变体。
 */
@Entity('experiments')
export class Experiment {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ nullable: true })
  teamId: number;

  /** 业务标识，如 cta_button / headline_test */
  @Column({ length: 64 })
  key: string;

  @Column({ length: 128 })
  name: string;

  /** draft / running / paused / stopped */
  @Index()
  @Column({ length: 16, default: 'draft' })
  status: string;

  @Column({ type: 'datetime', nullable: true })
  startedAt: Date;

  @Column({ type: 'datetime', nullable: true })
  endedAt: Date;

  @Column({ length: 64, nullable: true })
  createdBy: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
