import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * 线索与归因。
 * 「内容 → 互动 → 私信 → 线索」全链路可回溯：
 * sourcePlatform / sourceAccountId / sourceContentId / sourceCommentId / sourceSessionId 全部保留。
 * consentFlag 记录联系许可，stopFlag 记录用户要求停止触达（必须被尊重）。
 */
@Entity('leads')
export class Lead {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ nullable: true })
  teamId: number;

  @Column({ length: 32 })
  sourcePlatform: string;

  @Column({ nullable: true })
  sourceAccountId: number;

  @Index()
  @Column({ nullable: true })
  sourceContentId: number;

  @Column({ nullable: true })
  sourceCommentId: number;

  @Column({ nullable: true })
  sourceSessionId: number;

  /** 归属客户（同一客户跨平台线索统一挂到 Contact） */
  @Index()
  @Column({ nullable: true })
  contactId: number;

  @Column({ length: 128, nullable: true })
  contactName: string;

  /** 联系方式（公开表单 / 私信留资采集，跟进必需） */
  @Column({ length: 32, nullable: true })
  contactPhone: string;

  @Column({ length: 128, nullable: true })
  contactEmail: string;

  /** new / contacted / qualified / lost */
  @Index()
  @Column({ length: 16, default: 'new' })
  contactStatus: string;

  /** 是否已取得联系许可 */
  @Column({ default: false })
  consentFlag: boolean;

  /** 用户要求停止触达 */
  @Column({ default: false })
  stopFlag: boolean;

  @Column({ nullable: true })
  assignedTo: number;

  @Column({ length: 64, nullable: true })
  assignedName: string;

  /** pool(公海，未认领) / owned(已认领) */
  @Index()
  @Column({ length: 16, default: 'pool' })
  poolStatus: string;

  /** 最近一次跟进时间 */
  @Column({ type: 'datetime', nullable: true })
  lastContactAt: Date;

  /** 下次跟进时间（逾期提醒用） */
  @Index()
  @Column({ type: 'datetime', nullable: true })
  nextFollowUpAt: Date;

  @Column({ length: 255, nullable: true })
  remark: string;

  /** UTM 渠道归因（线上表单 / 投放带来） */
  @Column({ length: 64, nullable: true })
  utmSource: string;

  @Column({ length: 64, nullable: true })
  utmMedium: string;

  @Column({ length: 64, nullable: true })
  utmCampaign: string;

  /** 线索归属的 A/B 实验（获客对比用） */
  @Index()
  @Column({ nullable: true })
  experimentId: number;

  @Column({ length: 64, nullable: true })
  variantKey: string;

  /** AI 意向评分 0-100（获客智能化：来源/渠道/互动综合判断） */
  @Column({ type: 'int', nullable: true })
  aiScore: number;

  /** AI 自动标签 JSON 数组（如 ["高意向","价格敏感"]） */
  @Column({ type: 'text', nullable: true })
  aiTags: string;

  /** AI 画像 / 跟进建议摘要 */
  @Column({ type: 'text', nullable: true })
  aiSummary: string;

  @Column({ type: 'datetime', nullable: true })
  aiScoredAt: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
