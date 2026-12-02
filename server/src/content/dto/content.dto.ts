import { ArrayMaxSize, ArrayNotEmpty, IsArray, IsBoolean, IsIn, IsInt, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateContentDto {
  @IsString()
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsString()
  body?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  topic?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;

  /** 计划发布时间（内容日历排期）。ISO 字符串；省略表示不排期 */
  @IsOptional()
  @IsString()
  @MaxLength(32)
  scheduledPublishAt?: string;

  /** 内容形态：text / image / video / graphic */
  @IsOptional()
  @IsIn(['text', 'image', 'video', 'graphic'])
  mediaType?: string;

  /** 关联素材 ID（图文/视频内容挂载媒体） */
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  @Type(() => Number)
  assetIds?: number[];

  /** 标签（内容与素材统一标签体系） */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];
}

export class UpdateContentDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  body?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  topic?: string;

  /** 各平台变体：{ douyin: { title, body, tags } } */
  @IsOptional()
  @IsObject()
  platformVariants?: Record<string, any>;

  /** 计划发布时间（内容日历排期）。传 ISO 字符串设置；传空串清除排期；省略不变 */
  @IsOptional()
  @IsString()
  @MaxLength(32)
  scheduledPublishAt?: string;

  /** 内容形态：text / image / video / graphic */
  @IsOptional()
  @IsIn(['text', 'image', 'video', 'graphic'])
  mediaType?: string;

  /** 关联素材 ID（图文/视频内容挂载媒体）；传空数组清除 */
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  @Type(() => Number)
  assetIds?: number[];

  /** 标签（内容与素材统一标签体系）；传空数组清除标签 */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];
}

/** 用 AI 生成初稿 */
export class GenerateContentDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  promptTemplateId?: number;

  /** 不挂模板时直接给提示词 */
  @IsOptional()
  @IsString()
  prompt?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  modelId?: number;

  @IsOptional()
  @IsString()
  modelKey?: string;

  @IsOptional()
  @IsObject()
  variables?: Record<string, any>;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  topic?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;

  /**
   * 是否引用品牌知识库（默认 true）。
   * 关闭用于「试验性创作」，避免既有品牌话术限制发散。
   */
  @IsOptional()
  @IsBoolean()
  useKnowledge?: boolean;
}

/** 审核：提交审核 / 通过 / 驳回 */
export class ReviewContentDto {
  @IsIn(['submit', 'approved', 'rejected'])
  action: string;

  @IsOptional()
  @IsString()
  note?: string;

  /** 最低修改率（0~100），不传时用团队默认（默认 60） */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  minEditRatio?: number;

  /** 审批总级数（默认 1 单级；>1 开启多级审批，需逐级通过） */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  approvalLevels?: number;
}

/** 主题一键成稿：主题进，文章 / 标题 / 标签出 */
export class AutoDraftDto {
  @IsString()
  @MaxLength(255)
  topic: string;

  /** 目标平台（影响语气、篇幅与标签风格） */
  @IsOptional()
  @IsString()
  @MaxLength(32)
  platform?: string;

  /** 语气风格：专业 / 口语 / 种草 / 干货 等，自由文本 */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  tone?: string;

  @IsOptional()
  @IsIn(['short', 'medium', 'long'])
  length?: 'short' | 'medium' | 'long';

  /** 必须自然融入的关键词 */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  keywords?: string[];

  @IsOptional()
  @IsIn(['text', 'image', 'video', 'graphic'])
  mediaType?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  modelId?: number;

  @IsOptional()
  @IsString()
  modelKey?: string;

  /** 是否按标签自动推荐配图（默认 true） */
  @IsOptional()
  @IsBoolean()
  autoIllustrate?: boolean;

  @IsOptional()
  @IsBoolean()
  useKnowledge?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;
}

/** 对话式改稿：润色 / 扩写 / 缩写 / 自定义指令 */
export class ReviseContentDto {
  @IsIn(['polish', 'expand', 'shorten', 'custom'])
  action: 'polish' | 'expand' | 'shorten' | 'custom';

  /** action=custom 时的具体指令 */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  instruction?: string;

  /** 多轮上下文（前端保留最近若干轮） */
  @IsOptional()
  @IsArray()
  history?: { role: 'user' | 'assistant'; content: string }[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  modelId?: number;

  @IsOptional()
  @IsString()
  modelKey?: string;

  /** true 时把结果直接写回内容（并重算修改率）；false 只返回候选 */
  @IsOptional()
  @IsBoolean()
  apply?: boolean;
}

/** 素材推荐（自动配图） */
export class SuggestAssetsDto {
  /** 传 contentId 时自动取该内容的标题 / 标签作为检索条件 */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  contentId?: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  keywords?: string[];

  @IsOptional()
  @IsIn(['text', 'image', 'video', 'graphic'])
  mediaType?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;
}

/** 视频 / 文本生成任务 */
export class CreateGenerationTaskDto {
  @IsOptional()
  @IsIn(['video', 'text', 'tts', 'avatar', 'mixcut'])
  type?: string;

  @IsOptional()
  @Type(() => Number)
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

  @IsOptional()
  @IsArray()
  assetKeys?: string[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;
}

/** 多平台差异化版本：按目标平台批量生成 */
export class GenerateVariantsDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(7)
  @IsString({ each: true })
  platforms: string[];

  /** 额外语气要求（可选） */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  tone?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  modelId?: number;

  @IsOptional()
  @IsString()
  modelKey?: string;

  /** true 时允许重新生成并覆盖已有的人工修订版本（默认不覆盖） */
  @IsOptional()
  @IsBoolean()
  overwrite?: boolean;
}

/** 人工修订单个平台版本 */
export class SaveVariantDto {
  @IsString()
  @MaxLength(200)
  title: string;

  @IsString()
  body: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];
}
