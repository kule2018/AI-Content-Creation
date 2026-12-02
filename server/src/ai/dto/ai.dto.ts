import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { PageQueryDto } from '../../common/pagination';

/* ============================ 服务商 ============================ */

export class CreateProviderDto {
  @IsString()
  @MaxLength(64)
  name: string;

  @IsOptional()
  @IsIn(['openai', 'anthropic', 'custom'])
  type?: string;

  @IsString()
  baseUrl: string;

  /** 明文 Key，服务端加密后落库 */
  @IsOptional()
  @IsString()
  apiKey?: string;

  @IsOptional()
  @IsIn(['active', 'disabled'])
  status?: string;

  @IsOptional()
  @IsObject()
  extra?: Record<string, any>;

  @IsOptional()
  @IsString()
  remark?: string;
}

export class UpdateProviderDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  name?: string;

  @IsOptional()
  @IsIn(['openai', 'anthropic', 'custom'])
  type?: string;

  @IsOptional()
  @IsString()
  baseUrl?: string;

  @IsOptional()
  @IsString()
  apiKey?: string;

  @IsOptional()
  @IsIn(['active', 'disabled'])
  status?: string;

  @IsOptional()
  @IsObject()
  extra?: Record<string, any>;

  @IsOptional()
  @IsString()
  remark?: string;
}

/* ============================ 模型 ============================ */

export class CreateModelDto {
  @IsInt()
  @Min(1)
  providerId: number;

  @IsString()
  @MaxLength(128)
  modelKey: string;

  @IsString()
  @MaxLength(128)
  displayName: string;

  @IsOptional()
  @IsIn(['text', 'video', 'image', 'embedding', 'audio'])
  capability?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxTokens?: number;

  /** 输入单价（元 / 千 token） */
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  inputPrice?: number;

  /** 输出单价（元 / 千 token） */
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  outputPrice?: number;

  @IsOptional()
  @IsObject()
  params?: Record<string, any>;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsString()
  remark?: string;
}

export class UpdateModelDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  providerId?: number;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  modelKey?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  displayName?: string;

  @IsOptional()
  @IsIn(['text', 'video', 'image', 'embedding', 'audio'])
  capability?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxTokens?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  inputPrice?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  outputPrice?: number;

  @IsOptional()
  @IsObject()
  params?: Record<string, any>;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsString()
  remark?: string;
}

/** 模型列表查询 */
export class ModelQueryDto {
  page?: number;
  pageSize?: number;
  keyword?: string;
  capability?: string;
  providerId?: number;
}

/* ============================ 调用 ============================ */

/** Prompt 试跑 / 文本生成入参 */
export class InvokeTextDto {
  /** 二选一：指定已登记模型，或直接给裸参 */
  @IsOptional()
  @IsInt()
  modelId?: number;

  @IsOptional()
  @IsString()
  modelKey?: string;

  @IsString()
  prompt: string;

  @IsOptional()
  @IsObject()
  params?: Record<string, any>;
}

export class InvokeResultDto {
  model: string;
  content: string;
  latencyMs: number;
  usage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number };
  raw?: any;
}

/* ============================ 图像生成 ============================ */

/** 文生图入参（OpenAI 兼容 /images/generations） */
export class GenerateImageDto {
  @IsOptional()
  @IsInt()
  modelId?: number;

  @IsOptional()
  @IsString()
  modelKey?: string;

  @IsString()
  prompt: string;

  @IsOptional()
  @IsString()
  @IsIn(['1024x1024', '1792x1024', '1024x1792', '512x512', '768x768'])
  size?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  n?: number;

  /** 负面提示词（OpenAI 兼容服务商透传 negative_prompt） */
  @IsOptional()
  @IsString()
  negativePrompt?: string;

  /** 风格预设（vivid / natural / 服务商自定义） */
  @IsOptional()
  @IsString()
  style?: string;

  /** 随机种子，便于复现同一张图 */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  seed?: number;

  /** url（默认，返回图片地址）/ b64_json（返回 base64） */
  @IsOptional()
  @IsIn(['url', 'b64_json'])
  responseFormat?: string;
}

/** 图片生成历史查询 */
export class ImageGenerationQueryDto extends PageQueryDto {
  @IsOptional()
  @IsString()
  mode?: string;
}

export class GenerateImageResultDto {
  model: string;
  images: { url?: string; b64Json?: string; revisedPrompt?: string }[];
  latencyMs: number;
  raw?: any;
}

/* ============================ 图生图 / 视频 / 配音 ============================ */

/** 图生图入参（OpenAI 兼容 /images/edits，multipart） */
export class EditImageDto {
  @IsOptional()
  @IsInt()
  modelId?: number;

  @IsOptional()
  @IsString()
  modelKey?: string;

  /** 原图 base64（可带 data:image/png;base64, 前缀） */
  @IsString()
  imageBase64: string;

  @IsString()
  prompt: string;

  @IsOptional()
  @IsString()
  @IsIn(['1024x1024', '1792x1024', '1024x1792', '512x512', '768x768'])
  size?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  n?: number;

  /** 负面提示词（OpenAI 兼容服务商透传 negative_prompt） */
  @IsOptional()
  @IsString()
  negativePrompt?: string;

  /** 风格预设 */
  @IsOptional()
  @IsString()
  style?: string;

  /** 随机种子，便于复现 */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  seed?: number;

  @IsOptional()
  @IsIn(['url', 'b64_json'])
  responseFormat?: string;
}

/** 文生视频 / 图生视频入参（OpenAI Sora 兼容 /videos/generations） */
export class GenerateVideoDto {
  @IsOptional()
  @IsInt()
  modelId?: number;

  @IsOptional()
  @IsString()
  modelKey?: string;

  @IsString()
  prompt: string;

  /** 图生视频：首帧图片 URL */
  @IsOptional()
  @IsString()
  imageUrl?: string;

  /** 时长（秒） */
  @IsOptional()
  @IsInt()
  @Min(1)
  duration?: number;

  @IsOptional()
  @IsString()
  size?: string;

  @IsOptional()
  @IsObject()
  params?: Record<string, any>;
}

export class GenerateVideoResultDto {
  model: string;
  videos: { url?: string; b64Json?: string; coverUrl?: string }[];
  latencyMs: number;
  raw?: any;
}

/** 语音合成（TTS）入参（OpenAI 兼容 /audio/speech） */
export class TtsDto {
  @IsOptional()
  @IsInt()
  modelId?: number;

  @IsOptional()
  @IsString()
  modelKey?: string;

  @IsString()
  text: string;

  @IsOptional()
  @IsString()
  voice?: string;

  @IsOptional()
  @IsIn(['mp3', 'wav', 'opus'])
  format?: string;

  /** 语速 80~200（百分比），默认 100 */
  @IsOptional()
  @IsInt()
  @Min(80)
  speed?: number;
}

export class TtsResultDto {
  model: string;
  mimeType: string;
  audioBase64: string;
  latencyMs: number;
}
