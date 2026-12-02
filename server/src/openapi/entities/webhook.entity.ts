import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/** 出站 Webhook：当订阅的事件发生时，平台用 secret 做 HMAC-SHA256 签名后 POST 到 url */
@Entity('webhooks')
export class Webhook {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ nullable: true })
  teamId: number;

  @Column({ length: 512 })
  url: string;

  /** JSON 数组，如 ["content.created","content.published"] */
  @Column({ type: 'text' })
  events: string;

  /** HMAC 签名密钥（明文存储，用于出站签名） */
  @Column({ length: 64 })
  secret: string;

  /** active / disabled */
  @Column({ length: 16, default: 'active' })
  status: string;

  /** 最近一次投递状态：success / failed */
  @Column({ length: 16, nullable: true })
  lastStatus: string;

  @Column({ type: 'text', nullable: true })
  lastError: string;

  @Column({ type: 'datetime', nullable: true })
  lastFiredAt: Date;

  @Column({ length: 64, nullable: true })
  createdBy: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
