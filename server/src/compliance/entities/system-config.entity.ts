import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * 简单键值配置（系统级开关 / 文案）。
 * 用于承载「AI 生成内容标识」等合规开关，避免为单一开关单独建表。
 */
@Entity('system_config')
export class SystemConfig {
  @PrimaryGeneratedColumn()
  id: number;

  @Index({ unique: true })
  @Column({ length: 64 })
  key: string;

  /** 存 JSON 字符串，前端按约定解析 */
  @Column({ type: 'text' })
  value: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;
}
