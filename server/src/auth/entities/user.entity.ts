import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * 用户表。
 * passwordHash 默认不查出（select: false），需要校验密码时用 addSelect 显式取出，
 * 避免把哈希串带到任意列表接口里。
 */
@Entity('users')
export class User {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ length: 64 })
  name: string;

  @Index({ unique: true })
  @Column({ length: 128 })
  email: string;

  @Column({ length: 255, select: false })
  passwordHash: string;

  /** 角色编码：admin / operator / reviewer / agent / viewer */
  @Column({ length: 32, default: 'viewer' })
  roleCode: string;

  @Column({ nullable: true })
  teamId: number;

  /** active / disabled */
  @Column({ length: 16, default: 'active' })
  status: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
