import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * AI 调用账单。
 *
 * 每次文本调用落一条：token 用量、耗时、按模型单价估算的成本。
 * 线上产品的成本必须可核算（按团队 / 模型 / 场景 / 天），
 * 否则无法判断「AI 到底花在哪、是否该限流」。
 */
@Entity('ai_usage_logs')
export class AiUsageLog {
  @PrimaryGeneratedColumn()
  id: number;

  /** 归属团队（用于租户级成本与配额） */
  @Index()
  @Column({ nullable: true })
  teamId: number;

  @Column({ nullable: true })
  providerId: number;

  @Index()
  @Column({ length: 128 })
  modelKey: string;

  /** content_generate / content_variants / prompt_test / model_test / invoke */
  @Index()
  @Column({ length: 32, default: 'invoke' })
  scene: string;

  @Column({ type: 'int', default: 0 })
  promptTokens: number;

  @Column({ type: 'int', default: 0 })
  completionTokens: number;

  @Column({ type: 'int', default: 0 })
  totalTokens: number;

  @Column({ type: 'int', default: 0 })
  latencyMs: number;

  /** 估算成本（元），按模型单价 × token 计算 */
  @Column({ type: 'decimal', precision: 12, scale: 6, default: 0 })
  cost: number;

  @Column({ type: 'boolean', default: true })
  success: boolean;

  @Column({ length: 64, nullable: true })
  createdBy: string;

  @Index()
  @CreateDateColumn()
  createdAt: Date;
}
