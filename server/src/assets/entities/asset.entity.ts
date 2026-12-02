import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * 素材主表：所有生成素材与上传素材的统一资产库。
 * storageKey 是对象存储里的键（切换 S3/MinIO 时业务代码无感）；
 * tags 供发布任务按标签检索；platformReady 记录各平台适配状态；
 * sourceTaskId 关联生成任务，保证 AI 产出「不被后处理丢弃」。
 */
@Entity('assets')
export class Asset {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ nullable: true })
  teamId: number;

  @Column({ length: 128 })
  name: string;

  /** image / video / audio / doc */
  @Index()
  @Column({ length: 16, default: 'image' })
  type: string;

  /** 对象存储键 */
  @Column({ length: 255 })
  storageKey: string;

  @Column({ length: 128, nullable: true })
  mimeType: string;

  @Column({ type: 'bigint', default: 0 })
  sizeBytes: number;

  /** 标签 JSON 数组 */
  @Column({ type: 'text', nullable: true })
  tags: string;

  /** ai：AI 生成；upload：人工上传 */
  @Index()
  @Column({ length: 16, default: 'upload' })
  source: string;

  /** 各平台适配状态 JSON：{ douyin: true, xiaohongshu: false } */
  @Column({ type: 'text', nullable: true })
  platformReady: string;

  /** 关联的 AI 生成任务 ID（generation_tasks.id） */
  @Column({ nullable: true })
  sourceTaskId: number;

  /** 生成模型名（AI 来源时回写，便于回溯） */
  @Column({ length: 128, nullable: true })
  modelName: string;

  /** 图片 / 视频宽度（像素，服务端解析后入库，便于平台适配与展示） */
  @Column({ type: 'int', nullable: true })
  width: number;

  @Column({ type: 'int', nullable: true })
  height: number;

  /** 视频时长（毫秒） */
  @Column({ type: 'int', nullable: true })
  durationMs: number;

  /** active / deleted（软删进回收站） */
  @Index()
  @Column({ length: 16, default: 'active' })
  status: string;

  /** 存储分层：hot（热） / cold（冷存储） / archived（归档），由冷存储策略自动流转 */
  @Index()
  @Column({ length: 16, default: 'hot' })
  tier: string;

  /** 最近一次被实际访问（预览 / 下载 / 发布引用）的时间，用于冷存储阈值判定 */
  @Column({ type: 'datetime', nullable: true })
  lastAccessedAt: Date;

  /** 转入冷存储的时间 */
  @Column({ type: 'datetime', nullable: true })
  coldAt: Date;

  /** 扩展元数据 JSON：宽高、时长、封面候选、适配记录等 */
  @Column({ type: 'text', nullable: true })
  metadata: string;

  @Column({ length: 64, nullable: true })
  createdBy: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
