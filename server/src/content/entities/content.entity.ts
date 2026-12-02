import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * 内容（创作台产物）。
 * 合规要点（对齐 ai-social-matrix 的「AI 辅助而非替代」）：
 *  - aiRawVersion 保存 AI 原始输出，正文被人工修改后仍可比对；
 *  - editRatio 记录人工修改幅度，低于团队配置下限不允许进入发布队列；
 *  - reviewStatus 状态机：draft 草稿 → pending 待审核 → approved 已通过 / rejected 已驳回。
 */
@Entity('contents')
export class Content {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ nullable: true })
  teamId: number;

  @Column({ length: 200 })
  title: string;

  /** 当前正文（人工修改后的最终版本） */
  @Column({ type: 'text' })
  body: string;

  /** AI 原始输出，用于对照与计算修改率 */
  @Column({ type: 'text', nullable: true })
  aiRawVersion: string;

  @Column({ type: 'int', nullable: true })
  promptTemplateId: number;

  @Column({ length: 128, nullable: true })
  aiModel: string;

  /** 是否已人工修改 */
  @Column({ default: false })
  humanEdited: boolean;

  /** 人工修改幅度 0~100（相对 AI 原稿的差异占比） */
  @Column({ type: 'int', default: 0 })
  editRatio: number;

  /** 内容形态：text（纯文本）/ image（图片）/ video（视频）/ graphic（图文） */
  @Index()
  @Column({ length: 16, default: 'text' })
  mediaType: string;

  /** 关联素材 ID 数组（JSON），图文/视频内容挂载媒体附件 */
  @Column({ type: 'text', nullable: true })
  assetIds: string;

  /** 各平台变体 JSON：{ douyin: { title, body, tags }, xiaohongshu: {...} } */
  @Column({ type: 'text', nullable: true })
  platformVariants: string;

  /** draft / pending / approved / rejected */
  @Index()
  @Column({ length: 16, default: 'draft' })
  reviewStatus: string;

  @Column({ length: 255, nullable: true })
  reviewNote: string;

  @Column({ nullable: true })
  reviewerId: number;

  /** 选题 / 关键词，便于检索 */
  @Column({ length: 255, nullable: true })
  topic: string;

  @Column({ length: 64, nullable: true })
  createdBy: string;

  /** 标签（JSON 数组，规范化小写存储），内容与素材统一标签体系 */
  @Column({ type: 'text', nullable: true })
  tags: string;

  /** 计划发布时间：内容日历排期使用，未排期为 null */
  @Index()
  @Column({ type: 'datetime', nullable: true })
  scheduledPublishAt: Date;

  /** 审批当前层级（多级审批用，默认 1） */
  @Column({ type: 'int', default: 1 })
  approvalStep: number;

  /** 审批总级数（1 = 单级；>1 = 多级，需逐级通过） */
  @Column({ type: 'int', default: 1 })
  approvalLevels: number;

  /** 审批链记录 JSON：[{ step, action, reviewerId, reviewerName, at, note }] */
  @Column({ type: 'text', nullable: true })
  approvalChain: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
