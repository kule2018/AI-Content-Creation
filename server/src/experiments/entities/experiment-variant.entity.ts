import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** A/B 实验变体：trafficRatio 之和应为 100，payload 为变体配置（文案/封面等） */
@Entity('experiment_variants')
export class ExperimentVariant {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column()
  experimentId: number;

  @Column({ length: 64 })
  key: string;

  @Column({ length: 128 })
  name: string;

  /** 流量占比（0-100），同实验变体之和应为 100 */
  @Column({ type: 'int', default: 0 })
  trafficRatio: number;

  /** 变体配置 JSON：如 { title, body, cover } */
  @Column({ type: 'text', nullable: true })
  payload: string;

  @CreateDateColumn()
  createdAt: Date;
}
