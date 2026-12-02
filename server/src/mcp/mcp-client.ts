import { spawn, ChildProcess } from 'child_process';

/**
 * 极简 MCP 客户端（JSON-RPC 2.0）。
 *
 * 为什么不用官方 SDK：本模块需要同时支持 stdio 与 HTTP 两种传输、
 * 且要在 SDK 缺失/子路径版本漂移时仍能启动，因此直接按 MCP 协议实现最小可用客户端：
 *   initialize → notifications/initialized → tools/list → tools/call
 * 协议行为与官方 SDK 一致，后续若接入官方 SDK 只需替换本文件。
 */

/** MCP 协议版本 */
const PROTOCOL_VERSION = '2024-11-05';
/** 单次请求超时 */
const REQUEST_TIMEOUT = 30_000;

export interface McpToolDef {
  name: string;
  description?: string;
  inputSchema?: any;
}

export interface McpCallResult {
  content: any[];
  isError?: boolean;
}

/** 等待中的请求 */
interface Pending {
  resolve: (v: any) => void;
  reject: (e: Error) => void;
  timer: NodeJS.Timeout;
}

/** 会话基类：维护 id 自增与请求-响应配对 */
abstract class McpSessionBase {
  protected seq = 0;
  protected pending = new Map<number, Pending>();
  protected serverInfo: any = null;

  /** 发送一条 JSON-RPC 请求并等待响应 */
  request(method: string, params?: any): Promise<any> {
    const id = ++this.seq;
    const payload = { jsonrpc: '2.0', id, method, params: params ?? {} };
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method} 超时（${REQUEST_TIMEOUT}ms）`));
      }, REQUEST_TIMEOUT);
      this.pending.set(id, { resolve, reject, timer });
      this.send(payload).catch((e) => {
        this.pending.delete(id);
        clearTimeout(timer);
        reject(e);
      });
    });
  }

  /** 发送通知（无需响应） */
  notify(method: string, params?: any): void {
    void this.send({ jsonrpc: '2.0', method, params: params ?? {} }).catch(() => undefined);
  }

  /** 处理一条收到的 JSON-RPC 消息 */
  protected onMessage(msg: any): void {
    if (!msg || msg.id === undefined) return; // 通知类消息忽略
    const p = this.pending.get(msg.id);
    if (!p) return;
    this.pending.delete(msg.id);
    clearTimeout(p.timer);
    if (msg.error) p.reject(new Error(msg.error.message || 'MCP 返回错误'));
    else p.resolve(msg.result);
  }

  /** 初始化握手 */
  async initialize(): Promise<void> {
    const result = await this.request('initialize', {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: 'ai-social-matrix', version: '0.1.0' },
    });
    this.serverInfo = result;
    this.notify('notifications/initialized');
  }

  /** 拉取工具清单 */
  async listTools(): Promise<McpToolDef[]> {
    const res = await this.request('tools/list');
    return (res?.tools || []).map((t: any) => ({
      name: t.name,
      description: t.description || '',
      inputSchema: t.inputSchema ?? t.input_schema ?? {},
    }));
  }

  /** 调用工具 */
  async callTool(name: string, args: Record<string, any>): Promise<McpCallResult> {
    const res = await this.request('tools/call', { name, arguments: args || {} });
    return { content: res?.content || [], isError: !!res?.isError };
  }

  get info(): any {
    return this.serverInfo;
  }

  protected abstract send(payload: any): Promise<void>;
  abstract close(): Promise<void>;
}

/* ============================ stdio 传输 ============================ */

/**
 * stdio 传输允许执行的命令白名单。
 *
 * 为什么要白名单：注册 MCP 服务就是让服务器 spawn 一个进程，
 * 允许任意命令等于把服务器命令执行权限交给能写配置的人。
 * 需要扩展时用 MCP_ALLOWED_COMMANDS 环境变量（逗号分隔）。
 */
function allowedCommands(): string[] {
  return String(process.env.MCP_ALLOWED_COMMANDS || 'npx,node,python,python3,uvx,uv,docker')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

function assertCommandAllowed(command: string): void {
  const base = String(command || '').trim().toLowerCase().replace(/\\/g, '/').split('/').pop() || '';
  const name = base.replace(/\.(exe|cmd|bat|sh)$/, '');
  if (!name) throw new Error('MCP 命令不能为空');
  if (!allowedCommands().includes(name)) {
    throw new Error(`命令 ${base} 不在 MCP 允许列表内（当前允许：${allowedCommands().join(', ')}）`);
  }
}

/** 子进程环境：只透传运行必需变量 + 用户显式配置，不整包继承 process.env（里面有数据库口令与各类密钥） */
function childEnv(env: Record<string, any> = {}): Record<string, any> {
  const base: Record<string, any> = {
    PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
    LANG: process.env.LANG || 'C.UTF-8',
    HOME: process.env.HOME || '/tmp',
    TMPDIR: process.env.TMPDIR || '/tmp',
  };
  for (const [k, v] of Object.entries(env || {})) {
    if (v !== undefined && v !== null) base[String(k)] = String(v);
  }
  return base;
}

export class StdioMcpSession extends McpSessionBase {
  private buffer = '';
  private exited = false;

  private constructor(private readonly child: ChildProcess) {
    super();
    child.stdout?.on('data', (chunk) => this.onChunk(String(chunk)));
    child.stderr?.on('data', () => undefined);
    child.on('exit', () => {
      this.exited = true;
      for (const [, p] of this.pending) {
        clearTimeout(p.timer);
        p.reject(new Error('MCP 子进程已退出'));
      }
      this.pending.clear();
    });
  }

  /** 启动子进程并完成握手 */
  static async connect(command: string, args: string[] = [], env: Record<string, any> = {}): Promise<StdioMcpSession> {
    assertCommandAllowed(command);
    const child = spawn(command, args, {
      env: childEnv(env),
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: false,
      cwd: process.env.MCP_WORKDIR || '/tmp',
    });
    const session = new StdioMcpSession(child);
    try {
      await session.initialize();
    } catch (e) {
      session.close().catch(() => undefined);
      throw new Error(`MCP stdio 初始化失败：${(e as Error).message}`);
    }
    return session;
  }

  /** stdout 按行切分，逐条解析 JSON-RPC */
  private onChunk(chunk: string): void {
    this.buffer += chunk;
    let idx: number;
    while ((idx = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, idx).trim();
      this.buffer = this.buffer.slice(idx + 1);
      if (!line) continue;
      try {
        this.onMessage(JSON.parse(line));
      } catch {
        /* 非 JSON 行（如启动日志）忽略 */
      }
    }
  }

  protected async send(payload: any): Promise<void> {
    if (this.exited || !this.child.stdin) throw new Error('MCP 子进程不可用');
    this.child.stdin.write(JSON.stringify(payload) + '\n');
  }

  async close(): Promise<void> {
    try {
      this.child.kill();
    } catch {
      /* 已退出 */
    }
  }
}

/* ============================ HTTP 传输 ============================ */

export class HttpMcpSession extends McpSessionBase {
  private sessionId: string | null = null;

  private constructor(
    private readonly url: string,
    private readonly headers: Record<string, string>,
  ) {
    super();
  }

  static async connect(url: string, headers: Record<string, string> = {}): Promise<HttpMcpSession> {
    const session = new HttpMcpSession(url, headers);
    await session.initialize();
    return session;
  }

  protected async send(payload: any): Promise<void> {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...this.headers,
    };
    if (this.sessionId) headers['mcp-session-id'] = this.sessionId;

    const res = await fetch(this.url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT),
    } as RequestInit);
    const sid = res.headers?.get?.('mcp-session-id');
    if (sid) this.sessionId = sid;
    const text = await res.text();
    const msg = extractJsonRpc(text);
    if (!msg) {
      if (!res.ok) throw new Error(`MCP HTTP ${res.status}: ${text.slice(0, 200)}`);
      return; // 204 等无内容响应（通常对应通知）
    }
    this.onMessage(msg);
  }

  async close(): Promise<void> {
    this.sessionId = null;
  }
}

/**
 * 从响应体里提取 JSON-RPC 消息。
 * 支持两种形态：纯 JSON；或 SSE（若干 `data: {...}` 行）。
 */
function extractJsonRpc(text: string): any | null {
  const body = (text || '').trim();
  if (!body) return null;
  if (body.startsWith('{')) {
    try {
      return JSON.parse(body);
    } catch {
      return null;
    }
  }
  for (const line of body.split(/\r?\n/)) {
    if (!line.startsWith('data:')) continue;
    const data = line.slice(5).trim();
    if (!data || data === '[DONE]') continue;
    try {
      const parsed = JSON.parse(data);
      if (parsed && parsed.id !== undefined) return parsed;
    } catch {
      /* 忽略非法行 */
    }
  }
  return null;
}

export type McpSession = StdioMcpSession | HttpMcpSession;
