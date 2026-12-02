import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleDestroy } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CryptoService } from '../common/crypto.service';
import { McpServer } from './entities/mcp-server.entity';
import { McpTool } from './entities/mcp-tool.entity';
import { CallToolDto, CreateMcpServerDto, UpdateMcpServerDto } from './dto/mcp.dto';
import { HttpMcpSession, McpSession, McpToolDef, StdioMcpSession } from './mcp-client';

/**
 * MCP 服务编排。
 * 设计原则：
 *  1) 连接是「显式动作」——登记服务不会自动拉起子进程，避免后台偷偷跑进程；
 *  2) 工具清单落库——业务侧（评论回复、素材处理等）按名字调用，不感知传输细节；
 *  3) 高风险工具标记 riskLevel=high，编排层必须人工确认后才可执行。
 */
@Injectable()
export class McpService implements OnModuleDestroy {
  private readonly logger = new Logger(McpService.name);
  /** 已建立的连接：serverId -> session */
  private readonly sessions = new Map<number, McpSession>();

  constructor(
    @InjectRepository(McpServer) private readonly serverRepo: Repository<McpServer>,
    @InjectRepository(McpTool) private readonly toolRepo: Repository<McpTool>,
    private readonly crypto: CryptoService,
  ) {}

  /** 进程退出时确保所有子进程被回收 */
  async onModuleDestroy(): Promise<void> {
    for (const [id, session] of this.sessions) {
      try {
        await session.close();
      } catch {
        /* 忽略关闭异常 */
      }
      this.sessions.delete(id);
    }
  }

  /* ==================== 服务注册 ==================== */

  async listServers(): Promise<any[]> {
    const rows = await this.serverRepo.find({ order: { id: 'DESC' } });
    return rows.map((r) => this.toServerView(r, this.sessions.has(r.id)));
  }

  async createServer(dto: CreateMcpServerDto): Promise<any> {
    this.assertConfig(dto.transport || 'stdio', dto);
    const entity = this.serverRepo.create({
      name: dto.name,
      transport: dto.transport || 'stdio',
      command: dto.command,
      args: dto.args ? JSON.stringify(dto.args) : null,
      url: dto.url,
      env: dto.env ? this.crypto.encryptJson(dto.env) : null,
      enabled: dto.enabled ?? true,
      status: 'disconnected',
      remark: dto.remark,
    });
    const saved = await this.serverRepo.save(entity);
    return this.toServerView(saved, false);
  }

  async updateServer(id: number, dto: UpdateMcpServerDto): Promise<any> {
    const server = await this.serverRepo.findOne({ where: { id } });
    if (!server) throw new NotFoundException('MCP 服务不存在');
    if (dto.name !== undefined) server.name = dto.name;
    if (dto.transport !== undefined) server.transport = dto.transport;
    if (dto.command !== undefined) server.command = dto.command;
    if (dto.args !== undefined) server.args = dto.args ? JSON.stringify(dto.args) : null;
    if (dto.url !== undefined) server.url = dto.url;
    if (dto.env !== undefined) server.env = dto.env ? this.crypto.encryptJson(dto.env) : null;
    if (dto.enabled !== undefined) server.enabled = dto.enabled;
    if (dto.remark !== undefined) server.remark = dto.remark;

    this.assertConfig(server.transport, server as any);
    // 配置变了，旧连接作废
    await this.disconnect(id);
    server.status = 'disconnected';
    const saved = await this.serverRepo.save(server);
    return this.toServerView(saved, false);
  }

  async removeServer(id: number): Promise<{ id: number }> {
    await this.disconnect(id);
    await this.toolRepo.delete({ serverId: id });
    await this.serverRepo.delete(id);
    return { id };
  }

  /* ==================== 连接与工具 ==================== */

  /** 建立连接并同步工具清单 */
  async connect(id: number): Promise<{ ok: boolean; tools: McpToolDef[]; message?: string }> {
    const server = await this.serverRepo.findOne({ where: { id } });
    if (!server) throw new NotFoundException('MCP 服务不存在');
    if (!server.enabled) throw new BadRequestException('服务已停用，请先启用');

    try {
      await this.disconnect(id);
      const session = await this.openSession(server);
      const tools = await session.listTools();
      this.sessions.set(id, session);

      // 工具清单落库：已存在的按名字更新，新出现的插入
      const existing = await this.toolRepo.find({ where: { serverId: id } });
      const existMap = new Map(existing.map((t) => [t.name, t]));
      const toSave: McpTool[] = tools.map((t) => {
        const hit = existMap.get(t.name);
        const entity = hit ?? this.toolRepo.create({ serverId: id, name: t.name });
        entity.description = t.description || '';
        entity.inputSchema = JSON.stringify(t.inputSchema || {});
        entity.riskLevel = hit?.riskLevel ?? this.guessRisk(t.name);
        return entity;
      });
      await this.toolRepo.save(toSave);
      // 服务端已下线的工具软删（置为停用而非物理删除，保留历史引用）
      const alive = new Set(tools.map((t) => t.name));
      for (const old of existing) {
        if (!alive.has(old.name) && old.enabled) {
          old.enabled = false;
          await this.toolRepo.save(old);
        }
      }

      await this.serverRepo.update(id, { status: 'connected', lastError: null, toolsCount: tools.length });
      return { ok: true, tools };
    } catch (err) {
      const message = (err as Error).message;
      this.logger.warn(`MCP[${server.name}] 连接失败: ${message}`);
      await this.serverRepo.update(id, { status: 'error', lastError: message });
      return { ok: false, tools: [], message };
    }
  }

  async disconnect(id: number): Promise<{ id: number }> {
    const session = this.sessions.get(id);
    if (session) {
      try {
        await session.close();
      } catch {
        /* 忽略 */
      }
      this.sessions.delete(id);
    }
    await this.serverRepo.update(id, { status: 'disconnected' });
    return { id };
  }

  /** 工具清单（读库，不触发连接） */
  async listTools(serverId: number): Promise<any[]> {
    const rows = await this.toolRepo.find({ where: { serverId }, order: { id: 'ASC' } });
    return rows.map((t) => ({
      id: t.id,
      serverId: t.serverId,
      name: t.name,
      description: t.description,
      inputSchema: this.parseSchema(t.inputSchema),
      enabled: t.enabled,
      riskLevel: t.riskLevel,
    }));
  }

  /** 调用工具：没有活跃连接时自动重连一次 */
  async callTool(dto: CallToolDto): Promise<any> {
    let session = this.sessions.get(dto.serverId);
    if (!session) {
      const res = await this.connect(dto.serverId);
      if (!res.ok) throw new BadRequestException(`MCP 服务未连接：${res.message}`);
      session = this.sessions.get(dto.serverId);
    }
    if (!session) throw new BadRequestException('MCP 服务未连接');
    const result = await session.callTool(dto.toolName, dto.args || {});
    if (result.isError) {
      const text = (result.content || []).map((c: any) => c?.text).join('');
      throw new BadRequestException(text || '工具调用返回错误');
    }
    return { content: result.content };
  }

  /* ==================== 内部 ==================== */

  private async openSession(server: McpServer): Promise<McpSession> {
    const env = this.crypto.decryptJson<Record<string, any>>(server.env);
    if (server.transport === 'http') {
      if (!server.url) throw new BadRequestException('HTTP 传输缺少 url');
      return HttpMcpSession.connect(server.url, this.toStringMap(env));
    }
    if (!server.command) throw new BadRequestException('stdio 传输缺少 command');
    const args = this.parseArgs(server.args);
    return StdioMcpSession.connect(server.command, args, env);
  }

  private assertConfig(transport: string, dto: { command?: string; url?: string }): void {
    if (transport === 'http' && !dto.url) throw new BadRequestException('HTTP 传输必须填写 url');
    if (transport === 'stdio' && !dto.command) throw new BadRequestException('stdio 传输必须填写 command');
  }

  /** 依据工具名粗判风险：写操作类默认高风险，供编排层做人工确认门禁 */
  private guessRisk(name: string): string {
    const n = name.toLowerCase();
    if (/(publish|post|send|delete|update|write|create|upload)/.test(n)) return 'high';
    if (/(search|fetch|get|read|list|query)/.test(n)) return 'low';
    return 'medium';
  }

  private parseArgs(raw: string): string[] {
    try {
      const arr = JSON.parse(raw || '[]');
      return Array.isArray(arr) ? arr.map(String) : [];
    } catch {
      return [];
    }
  }

  private parseSchema(raw: string): any {
    try {
      return JSON.parse(raw || '{}');
    } catch {
      return {};
    }
  }

  private toStringMap(obj: Record<string, any>): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(obj || {})) out[k] = String(v);
    return out;
  }

  private toServerView(s: McpServer, connected: boolean): any {
    return {
      id: s.id,
      name: s.name,
      transport: s.transport,
      command: s.command,
      args: this.parseArgs(s.args),
      url: s.url,
      hasEnv: !!s.env,
      enabled: s.enabled,
      status: connected ? 'connected' : s.status,
      connected,
      lastError: s.lastError,
      toolsCount: s.toolsCount,
      remark: s.remark,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    };
  }
}
