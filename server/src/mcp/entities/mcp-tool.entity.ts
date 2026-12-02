import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * MCP 工具清单：连接服务后自动同步落库。
 * riskLevel 用于风控：high 风险工具（如「发布内容」「发送消息」）在业务编排中必须人工确认。
 */
@Entity('mcp_tools')
export class McpTool {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column()
  serverId: number;

  @Column({ length: 128 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string;

  /** JSON Schema（入参定义），前端据此动态生成调用表单 */
  @Column({ type: 'text', nullable: true })
  inputSchema: string;

  @Column({ default: true })
  enabled: boolean;

  /** low / medium / high */
  @Column({ length: 16, default: 'medium' })
  riskLevel: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
