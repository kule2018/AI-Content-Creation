import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * 选题热点库。
 *
 * 给创作台提供「选题灵感」来源：支持手动录入、从平台规则更新导入（行业趋势），
 * 按热度排序与过期控制，是多租户隔离的「选题中台」。
 */
@Entity('trending_topics')
export class TrendingTopic {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ nullable: true })
  teamId: number;

  @Column({ length: 200 })
  title: string;

  /** 选题说明 / 内容角度（与前端 description 字段对齐） */
  @Column({ type: 'text', nullable: true })
  description: string;

  /** 标签（JSON 数组，规范化小写存储），与内容 / 素材统一标签体系 */
  @Column({ type: 'text', nullable: true })
  tags: string;

  /** 来源平台：douyin / xiaohongshu / '*' 等 */
  @Index()
  @Column({ length: 32, default: '*' })
  platform: string;

  /** 来源：manual 手动 / rule_import 从平台规则更新导入 */
  @Column({ length: 32, default: 'manual' })
  source: string;

  /** 热度值（0-100000），用于排序与灵感推荐 */
  @Column({ type: 'int', default: 0 })
  heat: number;

  @Column({ length: 512, nullable: true })
  url: string;

  /** active 在用 / archived 已归档 */
  @Index()
  @Column({ length: 16, default: 'active' })
  status: string;

  /** 创作提示 / 选题角度备注 */
  @Column({ type: 'text', nullable: true })
  note: string;

  /** 热度过期时间：过期后不再进入灵感推荐 */
  @Column({ type: 'datetime', nullable: true })
  expiredAt: Date;

  @Column({ length: 64, nullable: true })
  createdBy: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
