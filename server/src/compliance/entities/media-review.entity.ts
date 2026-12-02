import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * 媒体审核记录（图片 / 视频 / 音频）。
 *
 * 与敏感词库的分工：文本走 sensitive_words 实时打分，媒体走本表留痕。
 * 一次审核可能由多个引擎共同判定（本地像素启发式 / 外部鉴黄接口 / OCR 文本 / ASR 转写），
 * 结论取最严格的一个（block > review > pass），引擎全部不可用时记 unsupported 而不是假装通过。
 */
@Entity('media_reviews')
export class MediaReview {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ nullable: true })
  teamId: number;

  /** 素材 ID（assets.id） */
  @Index()
  @Column()
  assetId: number;

  /** image / video / audio / doc */
  @Column({ length: 16 })
  assetType: string;

  /** pending / pass / review / block / unsupported / failed */
  @Index()
  @Column({ length: 16, default: 'pending' })
  status: string;

  /** 处置建议：pass / review / block */
  @Column({ length: 16, default: 'pass' })
  action: string;

  /** 风险分 0~100（多引擎取最大值） */
  @Column({ type: 'int', default: 0 })
  score: number;

  /** 命中标签 JSON 数组：色情/暴恐/敏感文本/OCR 命中词等 */
  @Column({ type: 'text', nullable: true })
  labels: string;

  /** ASR 转写 / OCR 识别出的文本（便于复核） */
  @Column({ type: 'text', nullable: true })
  transcript: string;

  /** 视频抽帧数量 */
  @Column({ type: 'int', default: 0 })
  frames: number;

  /** 参与的引擎标识（逗号分隔）：sharp / heuristic / nsfw-api / tesseract / asr-api */
  @Column({ length: 128, nullable: true })
  engine: string;

  /** 不可用引擎的降级原因（多行） */
  @Column({ type: 'text', nullable: true })
  reasons: string;

  /** 明细 JSON：每个引擎的原始判定、抽帧时间点等 */
  @Column({ type: 'text', nullable: true })
  detail: string;

  @Column({ length: 64, nullable: true })
  createdBy: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
