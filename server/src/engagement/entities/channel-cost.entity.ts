import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * 获客渠道成本。
 *
 * 线索已通过 utmSource / sourcePlatform 完成归因，但「花了多少钱」此前没有承载，
 * 导致只能看线索量、看不到获客成本（CPL）与转化成本。本表按渠道记录投放成本，
 * 供 `channelRoi()` 与线索归因对齐，输出单线索成本 / 单转化成本。
 */
@Entity('channel_costs')
export class ChannelCost {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ nullable: true })
  teamId: number;

  /** 渠道标识：与线索 utmSource 或 sourcePlatform 对齐 */
  @Index()
  @Column({ length: 64 })
  channel: string;

  /** 投放活动（可选，对应 utmCampaign） */
  @Column({ length: 64, nullable: true })
  campaign: string;

  @Column({ type: 'date', nullable: true })
  periodStart: Date;

  @Column({ type: 'date', nullable: true })
  periodEnd: Date;

  /** 该窗口内投入金额 */
  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  amount: number;

  @Column({ length: 255, nullable: true })
  note: string;

  @Column({ length: 64, nullable: true })
  createdBy: string;

  @CreateDateColumn()
  createdAt: Date;
}
