import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Prompt 模板历史版本：每次保存正文都留一份快照，
 * 支持「回滚到某版本」和「对比 AI 生成前后的改动」，满足可追溯要求。
 */
@Entity('prompt_template_versions')
export class PromptTemplateVersion {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column()
  templateId: number;

  @Column({ type: 'int' })
  version: number;

  @Column({ type: 'text' })
  content: string;

  @Column({ type: 'text', nullable: true })
  variables: string;

  @Column({ length: 255, nullable: true })
  changeNote: string;

  @Column({ length: 64, nullable: true })
  createdBy: string;

  @CreateDateColumn()
  createdAt: Date;
}
