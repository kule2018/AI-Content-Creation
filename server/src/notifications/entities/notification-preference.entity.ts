import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * 通知偏好：用户可关闭某些分类的定向通知（团队 / 系统公告不受偏好影响）。
 * 默认开启（enabled=true）；无记录即视为开启。
 */
@Entity('notification_preferences')
export class NotificationPreference {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ nullable: true })
  userId: number;

  /** publish / account / engagement / compliance / system */
  @Index()
  @Column({ length: 24 })
  category: string;

  @Column({ default: true })
  enabled: boolean;

  @CreateDateColumn()
  createdAt: Date;
}
