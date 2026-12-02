import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * Prompt 模板主表。
 * content 内使用 {{变量}} 占位；variables 是变量的声明表（键、说明、默认值、是否必填），
 * 前端据此渲染填参表单，并在渲染前校验必填项。
 */
@Entity('prompt_templates')
export class PromptTemplate {
  @PrimaryGeneratedColumn()
  id: number;

  /** 业务编码，供代码/工作流直接引用，如 xhs.title.generate */
  @Index({ unique: true })
  @Column({ length: 64 })
  code: string;

  @Column({ length: 128 })
  name: string;

  /** 场景：title 标题 / body 正文 / tags 话题 / video 视频脚本 / comment_reply 评论回复 / lead_reply 私信留资 */
  @Column({ length: 32, default: 'body' })
  scene: string;

  /** 适配平台：* 通用 / douyin / xiaohongshu / bilibili / kuaishou / wechat … */
  @Column({ length: 32, default: '*' })
  platform: string;

  @Column({ type: 'text' })
  content: string;

  /** 变量声明 JSON：[{ key, label, defaultValue, required }] */
  @Column({ type: 'text', nullable: true })
  variables: string;

  /** 当前版本号，每次保存内容自动 +1 */
  @Column({ type: 'int', default: 1 })
  version: number;

  /** draft / published / archived */
  @Column({ length: 16, default: 'draft' })
  status: string;

  @Column({ type: 'int', nullable: true })
  teamId: number;

  @Column({ length: 64, nullable: true })
  createdBy: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
