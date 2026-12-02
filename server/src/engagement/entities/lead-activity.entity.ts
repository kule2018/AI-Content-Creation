import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * 线索跟进记录（时间线）。
 *
 * 每一次触达 / 状态推进 / 分配都落到这里，形成可回溯的跟进轨迹：
 *  assign(分配) / note(备注) / call(电话) / wechat(微信) / dm(私信) / status(状态变更) / system(系统)
 */
@Entity('lead_activities')
export class LeadActivity {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ nullable: true })
  teamId: number;

  @Index()
  @Column()
  leadId: number;

  @Column({ length: 16, default: 'note' })
  type: string;

  @Column({ type: 'text' })
  content: string;

  /** 本次跟进把线索从哪个状态推进到哪个状态 */
  @Column({ length: 16, nullable: true })
  fromStatus: string;

  @Column({ length: 16, nullable: true })
  toStatus: string;

  @Column({ nullable: true })
  operatorId: number;

  @Column({ length: 64, nullable: true })
  operatorName: string;

  /** 本次跟进后约定的下次跟进时间 */
  @Column({ type: 'datetime', nullable: true })
  nextFollowUpAt: Date;

  @CreateDateColumn()
  createdAt: Date;
}
