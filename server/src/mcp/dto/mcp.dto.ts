import { IsArray, IsBoolean, IsIn, IsInt, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateMcpServerDto {
  @IsString()
  @MaxLength(64)
  name: string;

  @IsOptional()
  @IsIn(['stdio', 'http'])
  transport?: string;

  @IsOptional()
  @IsString()
  command?: string;

  @IsOptional()
  @IsArray()
  args?: string[];

  @IsOptional()
  @IsString()
  url?: string;

  /** 明文环境变量 / 请求头，服务端加密后落库 */
  @IsOptional()
  @IsObject()
  env?: Record<string, any>;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsString()
  remark?: string;
}

export class UpdateMcpServerDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  name?: string;

  @IsOptional()
  @IsIn(['stdio', 'http'])
  transport?: string;

  @IsOptional()
  @IsString()
  command?: string;

  @IsOptional()
  @IsArray()
  args?: string[];

  @IsOptional()
  @IsString()
  url?: string;

  @IsOptional()
  @IsObject()
  env?: Record<string, any>;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsString()
  remark?: string;
}

/** 工具调用入参 */
export class CallToolDto {
  @IsInt()
  serverId: number;

  @IsString()
  toolName: string;

  @IsOptional()
  @IsObject()
  args?: Record<string, any>;
}
