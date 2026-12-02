import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * 线上获客表单（落地页 / 小程序留资入口）。
 * formKey 为公开提交路径所用（/api/engagement/forms/:formKey/submit），无需登录。
 * fields 为表单字段定义 JSON，如 [{ name, label, type, required }]。
 * utm 默认值在提交时作为线索渠道归因起点（提交方可覆盖）。
 */
@Entity('lead_forms')
export class LeadForm {
  @PrimaryGeneratedColumn()
  id: number;

  @Index({ unique: true })
  @Column({ length: 64 })
  formKey: string;

  @Index()
  @Column({ nullable: true })
  teamId: number;

  @Column({ length: 128 })
  title: string;

  @Column({ type: 'text', nullable: true })
  description: string;

  /** 字段定义 JSON */
  @Column({ type: 'text', nullable: true })
  fields: string;

  @Column({ length: 64, nullable: true })
  utmSource: string;

  @Column({ length: 64, nullable: true })
  utmMedium: string;

  @Column({ length: 64, nullable: true })
  utmCampaign: string;

  /** active / disabled */
  @Column({ length: 16, default: 'active' })
  status: string;

  @Column({ length: 512, nullable: true })
  landingUrl: string;

  @Column({ length: 64, nullable: true })
  createdBy: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
