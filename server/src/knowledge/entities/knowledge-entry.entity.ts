import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * 品牌知识库条目。
 *
 * 作用：给 AI 生成提供「可引用的事实」，避免模型凭空编造产品参数、价格、承诺；
 * 生成时按关键词命中注入到 Prompt 前置段落，命中记录写入审计。
 * teamId 为空表示全局知识（所有团队可用）。
 */
@Entity('knowledge_entries')
export class KnowledgeEntry {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ nullable: true })
  teamId: number;

  /** brand 品牌调性 / product 产品信息 / faq 常见问题 / policy 合规话术 / other 其他 */
  @Index()
  @Column({ length: 24, default: 'other' })
  type: string;

  @Column({ length: 128 })
  title: string;

  @Column({ type: 'text' })
  content: string;

  /** 逗号分隔关键词，用于生成时的相关性匹配 */
  @Column({ length: 255, nullable: true })
  tags: string;

  /** 权重：越高越优先注入（0-100） */
  @Column({ type: 'int', default: 0 })
  priority: number;

  @Index()
  @Column({ type: 'boolean', default: true })
  enabled: boolean;

  /** 向量化嵌入（JSON 浮点数组，由 embedding 模型生成）；为空表示未向量化，检索时降级为关键词匹配 */
  @Column({ type: 'text', nullable: true })
  embedding: string;

  @Column({ length: 64, nullable: true })
  createdBy: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
