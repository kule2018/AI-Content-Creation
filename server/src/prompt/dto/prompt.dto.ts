import { ArrayNotEmpty, IsArray, IsIn, IsInt, IsObject, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

/** 变量声明 */
export class PromptVariableDto {
  @IsString()
  key: string;

  @IsOptional()
  @IsString()
  label?: string;

  @IsOptional()
  @IsString()
  defaultValue?: string;

  @IsOptional()
  required?: boolean;
}

export class CreateTemplateDto {
  @IsString()
  @MaxLength(64)
  code: string;

  @IsString()
  @MaxLength(128)
  name: string;

  @IsOptional()
  @IsIn(['title', 'body', 'tags', 'video', 'comment_reply', 'lead_reply'])
  scene?: string;

  @IsOptional()
  @IsString()
  platform?: string;

  @IsString()
  content: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PromptVariableDto)
  variables?: PromptVariableDto[];

  @IsOptional()
  @IsIn(['draft', 'published', 'archived'])
  status?: string;

  @IsOptional()
  @IsString()
  createdBy?: string;
}

export class UpdateTemplateDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  name?: string;

  @IsOptional()
  @IsIn(['title', 'body', 'tags', 'video', 'comment_reply', 'lead_reply'])
  scene?: string;

  @IsOptional()
  @IsString()
  platform?: string;

  @IsOptional()
  @IsString()
  content?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PromptVariableDto)
  variables?: PromptVariableDto[];

  @IsOptional()
  @IsIn(['draft', 'published', 'archived'])
  status?: string;

  /** 本次改动说明，写入版本快照 */
  @IsOptional()
  @IsString()
  changeNote?: string;

  @IsOptional()
  @IsString()
  createdBy?: string;

  /** 为 true 时不产生新版本快照（仅改状态等元数据） */
  @IsOptional()
  silent?: boolean;
}

/** 渲染入参 */
export class RenderDto {
  @IsOptional()
  @IsInt()
  templateId?: number;

  @IsOptional()
  @IsString()
  content?: string;

  @IsOptional()
  @IsObject()
  variables?: Record<string, any>;
}

/** 试跑入参：渲染 + 调模型 */
export class TestTemplateDto extends RenderDto {
  @IsOptional()
  @IsInt()
  modelId?: number;

  @IsOptional()
  @IsString()
  modelKey?: string;

  @IsOptional()
  @IsObject()
  params?: Record<string, any>;
}

/** 批量回滚 */
export class RollbackDto {
  @IsInt()
  versionId: number;

  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  ids?: number[];
}
