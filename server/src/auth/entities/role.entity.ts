import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * 角色表：RBAC 的权限真值。
 * permissions 为权限码数组，权限码复用前端路由名并支持前缀匹配：
 *   ['*']            → 全部
 *   ['analytics']    → analytics 组下全部子页面
 *   ['analytics-funnel'] → 仅该页面
 * 与前端 src/router/permissions.ts 保持同一套语义。
 */
@Entity('roles')
export class Role {
  @PrimaryGeneratedColumn()
  id: number;

  @Index({ unique: true })
  @Column({ length: 32 })
  code: string;

  @Column({ length: 64 })
  name: string;

  /** JSON 数组字符串 */
  @Column({ type: 'text' })
  permissions: string;

  @Column({ length: 255, nullable: true })
  remark: string;

  @CreateDateColumn()
  createdAt: Date;
}
