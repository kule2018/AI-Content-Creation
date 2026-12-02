import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** A/B 实验指标：按实验 + 变体 + 天聚合曝光与转化 */
@Entity('experiment_metrics')
export class ExperimentMetric {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column()
  experimentId: number;

  @Index()
  @Column({ length: 64 })
  variantKey: string;

  /** YYYY-MM-DD */
  @Index()
  @Column({ length: 10 })
  date: string;

  @Column({ type: 'int', default: 0 })
  exposures: number;

  @Column({ type: 'int', default: 0 })
  conversions: number;

  /** 获客线索数（AB 对比获客用） */
  @Column({ type: 'int', default: 0 })
  leadCount: number;
}
