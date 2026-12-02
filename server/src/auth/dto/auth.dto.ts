import { IsEmail, IsIn, IsInt, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { Transform, Type } from 'class-transformer';

export class LoginDto {
  /** 去掉首尾空格：从聊天 / 表格里复制的邮箱常带尾随空格，否则会被 IsEmail 判为格式错误 */
  @Transform(({ value }) => String(value ?? '').trim())
  @IsEmail({}, { message: '邮箱格式不正确' })
  email: string;

  @IsString({ message: '请输入密码' })
  @MinLength(6, { message: '密码至少 6 位' })
  password: string;
}

export class CreateUserDto {
  @IsString()
  @MaxLength(64)
  name: string;

  @IsEmail()
  email: string;

  @IsString()
  @MinLength(6)
  password: string;

  @IsOptional()
  @IsIn(['admin', 'operator', 'reviewer', 'agent', 'viewer'])
  roleCode?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;
}

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  name?: string;

  @IsOptional()
  @IsIn(['admin', 'operator', 'reviewer', 'agent', 'viewer'])
  roleCode?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;

  @IsOptional()
  @IsIn(['active', 'disabled'])
  status?: string;

  /** 重置密码（管理员操作） */
  @IsOptional()
  @IsString()
  @MinLength(6)
  password?: string;
}
