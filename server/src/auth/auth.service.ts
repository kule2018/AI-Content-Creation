import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleInit, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { User } from './entities/user.entity';
import { Team } from './entities/team.entity';
import { Role } from './entities/role.entity';
import { AuditService } from '../common/audit/audit.service';
import { CreateUserDto, LoginDto, UpdateUserDto } from './dto/auth.dto';

/** 角色与权限的初始定义，与前端 src/router/permissions.ts 保持一致 */
const ROLE_DEFS: { code: string; name: string; permissions: string[]; remark: string }[] = [
  { code: 'admin', name: '超级管理员', permissions: ['*'], remark: '全部权限' },
  {
    code: 'operator',
    name: '运营',
    permissions: ['dashboard', 'create', 'ai', 'assets', 'accounts', 'publish', 'analytics'],
    remark: '内容生产与矩阵分发',
  },
  {
    code: 'reviewer',
    name: '审核员',
    permissions: ['dashboard', 'create-content', 'create-review', 'create-templates', 'assets', 'compliance', 'ai-prompts'],
    remark: '聚焦待审核内容与敏感词',
  },
  { code: 'agent', name: '客服 / 获客', permissions: ['dashboard', 'engagement', 'analytics-funnel'], remark: '收件箱与线索' },
  { code: 'viewer', name: '只读观察者', permissions: ['dashboard', 'analytics'], remark: '只读' },
];

/**
 * 认证与组织服务：登录签发 JWT、用户信息与权限下发、用户 / 角色 / 团队管理，
 * 并在首次启动时播种默认角色、默认团队与管理员账号。
 */
@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name);

  /** 登录失败计数：email|ip → { count, firstAt, lockedUntil }（进程内限流，多实例需换 Redis） */
  private readonly loginFails = new Map<string, { count: number; firstAt: number; lockedUntil: number }>();
  private static readonly LOGIN_WINDOW_MS = 15 * 60_000;
  private static readonly LOGIN_MAX_FAILS = 5;
  private static readonly LOGIN_LOCK_MS = 15 * 60_000;

  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Team) private readonly teams: Repository<Team>,
    @InjectRepository(Role) private readonly roles: Repository<Role>,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  /** 启动播种：保证新库开箱即有可用账号与完整角色表 */
  async onModuleInit(): Promise<void> {
    try {
      await this.seed();
    } catch (err) {
      this.logger.error(`初始化种子数据失败：${(err as Error).message}`);
    }
  }

  private async seed(): Promise<void> {
    for (const def of ROLE_DEFS) {
      const exist = await this.roles.findOne({ where: { code: def.code } });
      if (!exist) {
        await this.roles.save(
          this.roles.create({
            code: def.code,
            name: def.name,
            permissions: JSON.stringify(def.permissions),
            remark: def.remark,
          }),
        );
      }
    }

    let team = await this.teams.findOne({ where: { name: '默认团队' } });
    if (!team) team = await this.teams.save(this.teams.create({ name: '默认团队' }));

    const email = this.config.get<string>('DEFAULT_ADMIN_EMAIL') || 'admin@example.com';
    const exist = await this.users.findOne({ where: { email } });
    if (!exist) {
      const password = this.config.get<string>('DEFAULT_ADMIN_PASSWORD') || 'admin123456';
      await this.users.save(
        this.users.create({
          name: '系统管理员',
          email,
          passwordHash: bcrypt.hashSync(password, 10),
          roleCode: 'admin',
          teamId: team.id,
          status: 'active',
        }),
      );
      this.logger.log(`已初始化管理员账号：${email}`);
    }
  }

  /* ==================== 登录 ==================== */

  private loginKey(email: string, ip?: string): string {
    return `${String(email || '').toLowerCase()}|${ip || '-'}`;
  }

  /** 锁定窗口内直接拒绝，避免暴力破解把 CPU 消耗在 bcrypt 上 */
  private assertLoginAllowed(key: string): void {
    const rec = this.loginFails.get(key);
    if (!rec) return;
    const now = Date.now();
    if (rec.lockedUntil > now) {
      const mins = Math.ceil((rec.lockedUntil - now) / 60_000);
      throw new UnauthorizedException(`登录尝试过于频繁，请 ${mins} 分钟后再试`);
    }
    if (now - rec.firstAt > AuthService.LOGIN_WINDOW_MS) this.loginFails.delete(key);
  }

  private recordLoginFailure(key: string): void {
    const now = Date.now();
    const rec = this.loginFails.get(key);
    if (!rec || now - rec.firstAt > AuthService.LOGIN_WINDOW_MS) {
      this.loginFails.set(key, { count: 1, firstAt: now, lockedUntil: 0 });
      return;
    }
    rec.count += 1;
    if (rec.count >= AuthService.LOGIN_MAX_FAILS) rec.lockedUntil = now + AuthService.LOGIN_LOCK_MS;
    // 简单内存治理：超过 5000 条时清理已过期项
    if (this.loginFails.size > 5000) {
      for (const [k, v] of this.loginFails) {
        if (v.lockedUntil < now && now - v.firstAt > AuthService.LOGIN_WINDOW_MS) this.loginFails.delete(k);
      }
    }
  }

  async login(dto: LoginDto, ip?: string) {
    const key = this.loginKey(dto.email, ip);
    this.assertLoginAllowed(key);

    const user = await this.users
      .createQueryBuilder('u')
      .addSelect('u.passwordHash')
      .where('u.email = :email', { email: dto.email })
      .getOne();

    // 统一错误文案，避免通过「账号不存在 / 密码错误」枚举已注册邮箱
    if (!user) {
      this.recordLoginFailure(key);
      throw new UnauthorizedException('邮箱或密码错误');
    }
    if (user.status !== 'active') throw new UnauthorizedException('账号已停用');
    if (!bcrypt.compareSync(dto.password, user.passwordHash)) {
      this.recordLoginFailure(key);
      throw new UnauthorizedException('邮箱或密码错误');
    }
    this.loginFails.delete(key);

    const payload = { sub: user.id, email: user.email, role: user.roleCode, teamId: user.teamId, name: user.name };
    const accessToken = this.jwt.sign(payload);

    await this.audit.record({
      userId: user.id,
      userName: user.name,
      action: 'auth.login',
      targetType: 'user',
      targetId: user.id,
      detail: { email: user.email },
      ip,
    });

    return { accessToken, user: await this.profile(user.id) };
  }

  /* ==================== 用户信息 ==================== */

  /**
   * 开放模式（AUTH_ENABLED=false）的合成档案：
   * 没有登录态时前端仍需一份「全权限管理员」来渲染菜单与按钮，
   * 否则 /auth/profile 会因 user 为空而 500，整站初始化失败。
   */
  devProfile() {
    return {
      id: 0,
      name: '本地管理员',
      email: 'dev@local',
      roleCode: 'admin',
      roleName: '管理员（开放模式）',
      teamId: null as number | null,
      teamName: null as string | null,
      status: 'active',
      permissions: ['*'],
      createdAt: new Date().toISOString(),
    };
  }

  /** 用户档案 + 权限码，前端据此渲染菜单与做按钮级鉴权 */
  async profile(userId: number) {
    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('用户不存在');
    const team = user.teamId ? await this.teams.findOne({ where: { id: user.teamId } }) : null;
    const role = await this.roles.findOne({ where: { code: user.roleCode } });
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      roleCode: user.roleCode,
      roleName: role?.name || user.roleCode,
      teamId: user.teamId,
      teamName: team?.name || null,
      status: user.status,
      permissions: this.parsePermissions(role?.permissions),
      createdAt: user.createdAt,
    };
  }

  async permissionsOf(roleCode: string): Promise<string[]> {
    const role = await this.roles.findOne({ where: { code: roleCode } });
    return this.parsePermissions(role?.permissions);
  }

  /* ==================== 用户管理（管理员） ==================== */

  async listUsers() {
    const rows = await this.users.find({ order: { id: 'ASC' } });
    const teamRows = await this.teams.find();
    const teamMap = new Map(teamRows.map((t) => [t.id, t.name]));
    return rows.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      roleCode: u.roleCode,
      teamId: u.teamId,
      teamName: teamMap.get(u.teamId) || null,
      status: u.status,
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
    }));
  }

  async createUser(dto: CreateUserDto, operator?: { userId?: number; userName?: string }) {
    const exist = await this.users.findOne({ where: { email: dto.email } });
    if (exist) throw new BadRequestException('邮箱已存在');
    const role = dto.roleCode ? await this.roles.findOne({ where: { code: dto.roleCode } }) : null;
    if (dto.roleCode && !role) throw new BadRequestException('角色不存在');
    if (dto.teamId) {
      const team = await this.teams.findOne({ where: { id: dto.teamId } });
      if (!team) throw new BadRequestException('团队不存在');
    }

    const saved = await this.users.save(
      this.users.create({
        name: dto.name,
        email: dto.email,
        passwordHash: bcrypt.hashSync(dto.password, 10),
        roleCode: dto.roleCode || 'viewer',
        teamId: dto.teamId ?? null,
        status: 'active',
      }),
    );
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'user.create',
      targetType: 'user',
      targetId: saved.id,
      detail: { email: saved.email, roleCode: saved.roleCode },
    });
    return this.profile(saved.id);
  }

  async updateUser(id: number, dto: UpdateUserDto, operator?: { userId?: number; userName?: string }) {
    const user = await this.users.findOne({ where: { id } });
    if (!user) throw new NotFoundException('用户不存在');
    if (dto.name !== undefined) user.name = dto.name;
    if (dto.roleCode !== undefined) {
      const role = await this.roles.findOne({ where: { code: dto.roleCode } });
      if (!role) throw new BadRequestException('角色不存在');
      user.roleCode = dto.roleCode;
    }
    if (dto.teamId !== undefined) user.teamId = dto.teamId;
    if (dto.status !== undefined) user.status = dto.status;
    if (dto.password) user.passwordHash = bcrypt.hashSync(dto.password, 10);
    await this.users.save(user);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'user.update',
      targetType: 'user',
      targetId: id,
      detail: { ...dto, password: undefined },
    });
    return this.profile(id);
  }

  /* ==================== 角色 / 团队 ==================== */

  async listRoles() {
    const rows = await this.roles.find({ order: { id: 'ASC' } });
    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      permissions: this.parsePermissions(r.permissions),
      remark: r.remark,
    }));
  }

  async listTeams() {
    const rows = await this.teams.find({ order: { id: 'ASC' } });
    return rows.map((t) => ({ id: t.id, name: t.name, parentId: t.parentId, createdAt: t.createdAt }));
  }

  private parsePermissions(raw: string): string[] {
    try {
      const arr = JSON.parse(raw || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }
}
