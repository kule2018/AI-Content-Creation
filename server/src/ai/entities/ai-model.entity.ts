import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * AI 模型。
 * capability 决定它在系统里能做哪种活：text 文案 / video 视频 / image 图片 / embedding 向量。
 * params 存默认采样参数（temperature、top_p、max_tokens 等），Prompt 试跑时作为默认值。
 */
@Entity('ai_models')
export class AiModel {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  providerId: number;

  /** 传给服务方的模型标识，如 gpt-4o / glm-4-plus */
  @Column({ length: 128 })
  modelKey: string;

  /** 界面展示名 */
  @Column({ length: 128 })
  displayName: string;

  /** text / video / image / embedding */
  @Column({ length: 32, default: 'text' })
  capability: string;

  @Column({ type: 'int', default: 4096 })
  maxTokens: number;

  /** 输入单价（元 / 千 token），用于成本估算；0 表示未配置（成本按 0 计） */
  @Column({ type: 'decimal', precision: 10, scale: 4, default: 0 })
  inputPrice: number;

  /** 输出单价（元 / 千 token） */
  @Column({ type: 'decimal', precision: 10, scale: 4, default: 0 })
  outputPrice: number;

  /** 默认采样参数 JSON：{ temperature, topP, ... } */
  @Column({ type: 'text', nullable: true })
  params: string;

  @Column({ default: true })
  enabled: boolean;

  /** healthy / degraded / down，由连通性测试回写 */
  @Column({ length: 16, default: 'unknown' })
  status: string;

  @Column({ type: 'int', nullable: true })
  latencyMs: number;

  @Column({ type: 'datetime', nullable: true })
  lastCheckAt: Date;

  @Column({ length: 255, nullable: true })
  remark: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
