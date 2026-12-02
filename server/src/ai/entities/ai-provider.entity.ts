import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * AI 服务商（渠道）。
 * 一个服务商下挂多个模型；apiKey 以密文存储（AES-256-GCM），永不出库到前端。
 */
@Entity('ai_providers')
export class AiProvider {
  @PrimaryGeneratedColumn()
  id: number;

  /** 展示名，如「OpenAI 官方」「智谱 GLM」「自建中转」 */
  @Column({ length: 64 })
  name: string;

  /** 协议类型：openai（兼容协议）/ anthropic / custom */
  @Column({ length: 32, default: 'openai' })
  type: string;

  /** 接口根地址，如 https://api.openai.com/v1 */
  @Column({ length: 255 })
  baseUrl: string;

  /** 加密后的 API Key */
  @Column({ type: 'text', nullable: true })
  apiKey: string;

  /** active / disabled */
  @Column({ length: 16, default: 'active' })
  status: string;

  /** 额外请求头等配置（JSON 字符串） */
  @Column({ type: 'text', nullable: true })
  extra: string;

  @Column({ length: 255, nullable: true })
  remark: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
