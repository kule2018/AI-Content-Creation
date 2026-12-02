import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * 站内通知（告警中心）。
 *
 * 与 WebSocket 的 `notify` 事件区别：
 *  - `notify` 是瞬时事件，只推给在线的客户端，刷新即丢失；
 *  - 本实体是「落库后的通知」，支持未读计数、已读标记、历史检索与跨端同步。
 * 业务侧统一调用 NotificationsService.push()：先落库，再由它转发 WebSocket 事件，避免两套逻辑漂移。
 */
@Entity('notifications')
export class Notification {
  @PrimaryGeneratedColumn()
  id: number;

  /** 归属团队；为空表示全局通知（所有团队可见，如系统维护公告） */
  @Index()
  @Column({ nullable: true })
  teamId: number;

  /** 定向接收者；为空表示团队广播（团队成员均可见），不为空时仅供该用户查看 */
  @Index()
  @Column({ nullable: true })
  userId: number;

  /** info / success / warning / danger */
  @Index()
  @Column({ length: 16, default: 'info' })
  level: string;

  /** publish / account / engagement / compliance / system */
  @Index()
  @Column({ length: 24, default: 'system' })
  category: string;

  @Column({ length: 128 })
  title: string;

  @Column({ type: 'text' })
  text: string;

  /** 点击通知后跳转的前端路由（为空表示纯提示） */
  @Column({ length: 255, nullable: true })
  linkPath: string;

  /** 触发来源，便于排查（如 publish.fail / engagement.risk / account.expire） */
  @Column({ length: 64, nullable: true })
  source: string;

  /**
   * 去重键：同一键在 10 分钟窗口内只保留一条，
   * 避免限流 / 连续失败场景下把抽屉刷成告警风暴。
   */
  @Index()
  @Column({ length: 128, nullable: true })
  dedupeKey: string;

  @Index()
  @Column({ type: 'boolean', default: false })
  read: boolean;

  @Column({ type: 'datetime', nullable: true })
  readAt: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
