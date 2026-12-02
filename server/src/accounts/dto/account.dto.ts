import { IsIn, IsInt, IsObject, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { Type } from 'class-transformer';

/** 内置平台（供参考；自定义平台在「平台配置」页手动接入，校验见 PLATFORM_CODE_RE） */
export const PLATFORMS = ['douyin', 'xiaohongshu', 'bilibili', 'kuaishou', 'wechat', 'weibo', 'toutiao', 'zhihu', 'other'];

/** 平台标识格式：2-32 位小写字母/数字/下划线，且以字母开头（兼容内置与自定义平台） */
const PLATFORM_CODE_RE = /^[a-z][a-z0-9_]{1,31}$/;

export class CreateAccountDto {
  @Matches(PLATFORM_CODE_RE, { message: '平台标识格式不正确' })
  platform: string;

  @IsString()
  @MaxLength(128)
  accountName: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  accountUid?: string;

  @IsOptional()
  @IsIn(['api', 'cookie', 'oauth'])
  authType?: string;

  /** 明文凭证，服务端加密后落库 */
  @IsOptional()
  @IsString()
  credential?: string;

  @IsOptional()
  @IsObject()
  proxyConfig?: Record<string, any>;

  @IsOptional()
  @IsObject()
  fingerprint?: Record<string, any>;

  @IsOptional()
  @IsIn(['active', 'disabled', 'expired'])
  status?: string;

  /** 登录态到期时间（ISO 字符串） */
  @IsOptional()
  @IsString()
  loginExpiresAt?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;

  @IsOptional()
  @IsString()
  remark?: string;
}

export class UpdateAccountDto {
  @IsOptional()
  @Matches(PLATFORM_CODE_RE, { message: '平台标识格式不正确' })
  platform?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  accountName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  accountUid?: string;

  @IsOptional()
  @IsIn(['api', 'cookie', 'oauth'])
  authType?: string;

  /** 传了才覆盖；留空表示不修改 */
  @IsOptional()
  @IsString()
  credential?: string;

  @IsOptional()
  @IsObject()
  proxyConfig?: Record<string, any>;

  @IsOptional()
  @IsObject()
  fingerprint?: Record<string, any>;

  @IsOptional()
  @IsIn(['active', 'disabled', 'expired'])
  status?: string;

  @IsOptional()
  @IsString()
  loginExpiresAt?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;

  @IsOptional()
  @IsString()
  remark?: string;
}

/** 凭证轮换：必须提供新凭证（或新的到期时间） */
export class RotateCredentialDto {
  @IsOptional()
  @IsString()
  credential?: string;

  @IsOptional()
  @IsString()
  loginExpiresAt?: string;
}
