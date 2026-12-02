import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * MCP 服务注册表。
 * transport:
 *  - stdio：本地子进程（command + args + env），最常见，如 npx -y @xxx/mcp-server
 *  - http ：远端 HTTP 端点（URL + 请求头），适合团队共享的服务
 * env 为敏感信息（常含 Token），加密存储。
 */
@Entity('mcp_servers')
export class McpServer {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ length: 64 })
  name: string;

  @Column({ length: 16, default: 'stdio' })
  transport: string;

  /** stdio 模式：可执行命令，如 npx / node / python */
  @Column({ length: 255, nullable: true })
  command: string;

  /** stdio 模式：命令参数（JSON 数组字符串） */
  @Column({ type: 'text', nullable: true })
  args: string;

  /** http 模式：端点地址 */
  @Column({ length: 255, nullable: true })
  url: string;

  /** http 模式：附加请求头；stdio 模式：子进程环境变量（加密 JSON） */
  @Column({ type: 'text', nullable: true })
  env: string;

  @Column({ default: true })
  enabled: boolean;

  /** disconnected / connected / error */
  @Column({ length: 16, default: 'disconnected' })
  status: string;

  @Column({ type: 'text', nullable: true })
  lastError: string;

  @Column({ type: 'int', default: 0 })
  toolsCount: number;

  @Column({ length: 255, nullable: true })
  remark: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
