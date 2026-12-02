import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * 客户主数据（联系人档案）。
 *
 * 同一客户在不同平台 / 不同内容下会不断产生新线索，线索只是「触点」；
 * Contact 把这些触点归并成一个可复用的客户档案，支撑「客户 360」与跨平台去重。
 * 归并键：团队 + 姓名（同名自动挂同一档案，人工可再合并）。
 */
@Entity('contacts')
export class Contact {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ nullable: true })
  teamId: number;

  @Index()
  @Column({ length: 128 })
  name: string;

  @Column({ length: 32, nullable: true })
  phone: string;

  @Column({ length: 128, nullable: true })
  email: string;

  /** 出现过的平台（JSON 数组） */
  @Column({ type: 'text', nullable: true })
  platforms: string;

  @Column({ type: 'int', default: 0 })
  leadCount: number;

  @Column({ type: 'int', default: 0 })
  qualifiedCount: number;

  /** 客户名下线索的最高 AI 意向分 */
  @Column({ type: 'int', nullable: true })
  aiScore: number;

  @Column({ type: 'datetime', nullable: true })
  lastContactAt: Date;

  @Column({ length: 255, nullable: true })
  remark: string;

  @Column({ length: 64, nullable: true })
  createdBy: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
