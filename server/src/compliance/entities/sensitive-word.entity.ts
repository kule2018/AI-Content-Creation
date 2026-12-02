import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * 敏感词 / 违禁词库（可维护）。
 * category：spam 垃圾 / abuse 辱骂 / ad 广告导流 / competitor 竞品 / political 涉政 / other 其他
 * level：low / medium / high（high 直接熔断）
 * action：mask 打码 / block 禁止 / review 转人工
 */
@Entity('sensitive_words')
export class SensitiveWord {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ length: 32, default: 'other' })
  category: string;

  @Column({ length: 128 })
  word: string;

  @Column({ length: 16, default: 'medium' })
  level: string;

  @Column({ length: 16, default: 'review' })
  action: string;

  @Column({ default: true })
  enabled: boolean;

  /** 团队级词库；为 null 表示平台通用词库 */
  @Column({ nullable: true })
  teamId: number | null;

  @CreateDateColumn()
  createdAt: Date;
}
