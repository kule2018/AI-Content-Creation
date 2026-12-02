import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * 内容版本快照。
 *
 * 创作台反复改稿时，每一次「创建 / AI 生成 / 人工改稿 / 审核通过 / 回退」都会落一条快照，
 * 形成可回溯的时间线。创作者可对比任意两个版本的标题 / 正文 / 标签，并把历史版本一键恢复。
 *
 * 快照是内容的只读副本，不直接参与发布；恢复时是把快照字段写回当前内容并再生成一条 `restore` 快照。
 */
@Entity('content_versions')
export class ContentVersion {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ type: 'int' })
  contentId: number;

  @Index()
  @Column({ type: 'int', nullable: true })
  teamId: number;

  @Column({ length: 200 })
  title: string;

  @Column({ type: 'text' })
  body: string;

  /** 标签 JSON 数组 */
  @Column({ type: 'text', nullable: true })
  tags: string;

  /** 关联素材 ID 数组 JSON */
  @Column({ type: 'text', nullable: true })
  assetIds: string;

  @Column({ length: 16, default: 'text' })
  mediaType: string;

  /** 各平台变体 JSON */
  @Column({ type: 'text', nullable: true })
  platformVariants: string;

  /** create / generate / edit / approved / restore */
  @Column({ length: 16, default: 'edit' })
  snapshotType: string;

  @Column({ length: 255, nullable: true })
  note: string;

  @Column({ length: 64, nullable: true })
  createdBy: string;

  @Column({ type: 'int', nullable: true })
  createdByUser: number;

  @CreateDateColumn()
  createdAt: Date;
}
