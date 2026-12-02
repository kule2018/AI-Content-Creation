import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * 平台规则更新订阅。
 * 真实环境由定时任务抓取各平台官方公告 / 规则中心并入库；
 * 演示环境通过 /api/compliance/platform-updates/refresh 写入示例，用于驱动「规则更新提醒」。
 */
@Entity('platform_rule_updates')
export class PlatformRuleUpdate {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ length: 32 })
  platform: string;

  @Column({ length: 255 })
  title: string;

  @Column({ type: 'text', nullable: true })
  summary: string | null;

  @Column({ length: 512, nullable: true })
  url: string | null;

  @Column({ type: 'datetime', nullable: true })
  publishedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;
}
