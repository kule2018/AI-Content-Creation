import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { randomBytes } from 'crypto';
import { Repository } from 'typeorm';
import { User } from './entities/user.entity';

/** JWT 载荷结构（与 AuthService.login 签发的内容一致） */
export interface JwtPayload {
  sub: number;
  email: string;
  role: string;
  teamId: number | null;
  name: string;
}

/** 校验通过后挂到 request.user 上的结构 */
export interface RequestUser {
  userId: number;
  email: string;
  role: string;
  teamId: number | null;
  name: string;
}

/** 用户状态缓存时长（毫秒）：避免每个请求都查库，同时保证停用 / 降权能较快生效 */
const USER_CACHE_TTL = 30_000;

/**
 * 本地开发用的一次性密钥（进程内只生成一次）。
 * 该函数被 JwtModule 工厂、JwtStrategy 构造函数、WebSocket 网关三处调用：
 * 若每次调用都生成新的随机串，签发侧与校验侧拿到的钥匙不同，
 * 未配置 JWT_SECRET 时会出现「登录成功但后续请求全部 401 / WebSocket 握手全部被拒」。
 */
let devSecret: string | null = null;

/**
 * 解析 JWT 密钥（签发与校验共用同一套规则，避免「签发的钥匙和校验的钥匙不是同一把」）。
 * 生产环境未配置 / 过弱直接抛错；本地开发回落到进程内唯一的一次性随机密钥。
 */
export function resolveJwtSecret(config: ConfigService): string {
  const secret = config.get<string>('JWT_SECRET');
  if (secret && secret.length >= 16) return secret;
  if ((process.env.NODE_ENV || '') === 'production') {
    throw new Error('JWT_SECRET 未配置或过弱（≥16 位）：生产环境拒绝启动');
  }
  if (!devSecret) {
    devSecret = randomBytes(32).toString('hex');
    console.warn('[auth] 未检测到 JWT_SECRET，已使用一次性随机密钥（仅本地开发，重启后旧令牌失效）');
  }
  return devSecret;
}

/**
 * JWT 校验策略。
 *
 * 两点与「能跑就行」的实现不同：
 *  1. 密钥没有可用兜底值：生产未配置直接启动失败（带默认密钥上线等于开放自签令牌）；
 *  2. validate() 会回查用户表：用户被停用 / 删除 / 降权 / 换团队后，旧令牌在缓存窗口（30s）后立即失效，
 *     而不是继续生效到 8 小时过期。
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  private readonly logger = new Logger(JwtStrategy.name);
  private readonly cache = new Map<number, { user: RequestUser; at: number }>();

  constructor(
    config: ConfigService,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: resolveJwtSecret(config),
    });
  }

  async validate(payload: JwtPayload): Promise<RequestUser> {
    if (!payload?.sub) throw new UnauthorizedException('令牌无效');

    const cached = this.cache.get(payload.sub);
    if (cached && Date.now() - cached.at < USER_CACHE_TTL) return cached.user;

    const row = await this.users.findOne({ where: { id: payload.sub } });
    if (!row) throw new UnauthorizedException('用户不存在或已被删除');
    if (row.status !== 'active') throw new UnauthorizedException('账号已停用');

    // 以库里的角色 / 团队为准：管理员改权限后无需等令牌过期
    const user: RequestUser = {
      userId: row.id,
      email: row.email,
      role: row.roleCode,
      teamId: row.teamId ?? null,
      name: row.name,
    };
    this.cache.set(row.id, { user, at: Date.now() });
    if (this.cache.size > 500) this.cache.clear();
    return user;
  }
}
