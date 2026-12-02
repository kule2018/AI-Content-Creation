import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * 审计日志：仅追加（系统不提供更新 / 删除接口），记录
 * 「谁在什么时间对哪个目标执行了什么动作」，支持按用户 / 目标 / 时间检索。
 */
@Entity('audit_logs')
export class AuditLog {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ nullable: true })
  userId: number;

  /** 操作人快照（用户被删除后仍可追溯） */
  @Column({ length: 64, nullable: true })
  userName: string;

  /** 涉及到的矩阵账号（有则填） */
  @Index()
  @Column({ nullable: true })
  accountId: number;

  /** 动作：auth.login / content.create / publish.task.create … */
  @Index()
  @Column({ length: 64 })
  action: string;

  /** 目标类型：user / content / publish_task / lead … */
  @Column({ length: 64, nullable: true })
  targetType: string;

  @Column({ length: 64, nullable: true })
  targetId: string;

  /** 明细（JSON 字符串），不写敏感字段（密码、凭证明文） */
  @Column({ type: 'text', nullable: true })
  detail: string;

  @Column({ length: 64, nullable: true })
  ip: string;

  @Index()
  @CreateDateColumn()
  createdAt: Date;
}
