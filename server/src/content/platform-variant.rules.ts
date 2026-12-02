/**
 * 多平台差异化版本规则。
 *
 * 一稿原样群发到矩阵账号容易被判低质 / 重复内容，因此同一条内容需要按平台
 * 生成不同的标题、正文与话题。这里的 code 与账号 platform、前端 PLATFORM_OPTIONS
 * 保持一致，发布时按「账号所属平台」挑选对应版本，不依赖人工逐账号填写。
 */

export interface PlatformVariant {
  title: string;
  body: string;
  tags: string[];
  /** AI 原稿永久保留，人工修订后仍可对照 */
  aiRaw?: { title: string; body: string; tags: string[] };
  humanEdited?: boolean;
  model?: string;
  generatedAt?: string;
  updatedAt?: string;
  /** 生成 / 保存时的合规预检结果（block 的版本不会落库） */
  compliance?: { action: string; level: string; words: string[] };
}

export interface PlatformVariantRule {
  code: string;
  label: string;
  titleMax: number;
  bodyMin: number;
  bodyMax: number;
  tagsMin: number;
  tagsMax: number;
  /** 文风要求，直接写进生成提示词 */
  style: string;
  /** 话题标签写法，用于页面提示与正文拼装 */
  tagFormat: string;
}

export const PLATFORM_VARIANT_RULES: PlatformVariantRule[] = [
  {
    code: 'douyin',
    label: '抖音',
    titleMax: 30,
    bodyMin: 60,
    bodyMax: 300,
    tagsMin: 3,
    tagsMax: 5,
    style: '开头 1 句强钩子，短句口语化，突出利益点与前 3 秒信息密度，适合口播 / 图文快读',
    tagFormat: '#话题',
  },
  {
    code: 'xiaohongshu',
    label: '小红书',
    titleMax: 20,
    bodyMin: 100,
    bodyMax: 800,
    tagsMin: 4,
    tagsMax: 8,
    style: '第一人称种草口吻，分点写体验与避坑，适度使用 emoji，结尾给互动提问，不夸大功效',
    tagFormat: '#话题',
  },
  {
    code: 'bilibili',
    label: 'B站',
    titleMax: 40,
    bodyMin: 150,
    bodyMax: 1000,
    tagsMin: 3,
    tagsMax: 6,
    style: '信息量优先，允许小标题分段，说明背景与结论依据，语气平实不煽动，适合专栏 / 视频简介',
    tagFormat: '#话题',
  },
  {
    code: 'kuaishou',
    label: '快手',
    titleMax: 30,
    bodyMin: 60,
    bodyMax: 300,
    tagsMin: 3,
    tagsMax: 5,
    style: '直白接地气，少用书面语，突出真实场景与结果，避免长从句',
    tagFormat: '#话题',
  },
  {
    code: 'wechat',
    label: '视频号 / 公众号',
    titleMax: 32,
    bodyMin: 200,
    bodyMax: 1600,
    tagsMin: 0,
    tagsMax: 3,
    style: '完整叙事与信息增量，段落清晰、结论克制，不使用平台外引流话术',
    tagFormat: '#话题',
  },
  {
    code: 'weibo',
    label: '微博',
    titleMax: 28,
    bodyMin: 40,
    bodyMax: 300,
    tagsMin: 1,
    tagsMax: 3,
    style: '一句话给结论，热点语境下表达观点，短段落，话题置于正文',
    tagFormat: '#话题#',
  },
  {
    code: 'other',
    label: '通用平台',
    titleMax: 40,
    bodyMin: 80,
    bodyMax: 1000,
    tagsMin: 2,
    tagsMax: 5,
    style: '通用社交媒体表达，结构清晰、信息准确，不绑定特定平台话术',
    tagFormat: '#话题',
  },
];

const RULE_MAP = new Map(PLATFORM_VARIANT_RULES.map((r) => [r.code, r]));

export function variantRule(code: string): PlatformVariantRule | undefined {
  return RULE_MAP.get(String(code || '').trim().toLowerCase());
}

/** 发布时挑选版本：只认「标题 + 正文齐全」的版本，其余一律回退原稿 */
export function pickPlatformVariant(variants: unknown, platform: string): PlatformVariant | null {
  if (!variants || typeof variants !== 'object') return null;
  const v = (variants as Record<string, any>)[String(platform || '').trim().toLowerCase()];
  if (!v || typeof v !== 'object') return null;
  const title = String(v.title || '').trim();
  const body = String(v.body || '').trim();
  if (!title || !body) return null;
  return {
    title,
    body,
    tags: Array.isArray(v.tags) ? v.tags.map((t: any) => String(t || '').trim()).filter(Boolean) : [],
  };
}

/** 标签规范化：去 #、去空白、去重、按平台上限截断 */
export function normalizeVariantTags(tags: unknown, rule: PlatformVariantRule): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of Array.isArray(tags) ? tags : []) {
    const s = String(t || '')
      .replace(/^#|#$/g, '')
      .trim()
      .slice(0, 24);
    if (!s || seen.has(s.toLowerCase())) continue;
    seen.add(s.toLowerCase());
    out.push(s);
    if (out.length >= rule.tagsMax) break;
  }
  return out;
}

/**
 * 把话题标签拼进正文末尾（发布器只接收 title / body，没有独立标签字段）。
 * 正文中已出现过的标签不重复追加；微博使用 #话题# 格式。
 */
export function appendVariantTags(body: string, tags: string[], platform: string): string {
  const clean = (tags || []).map((t) => String(t || '').replace(/^#|#$/g, '').trim()).filter(Boolean);
  if (!clean.length) return body;
  const source = String(body || '');
  const pending = clean.filter((t) => !source.toLowerCase().includes(`#${t.toLowerCase()}`));
  if (!pending.length) return source;
  const weibo = String(platform) === 'weibo';
  const suffix = pending.map((t) => (weibo ? `#${t}#` : `#${t}`)).join(' ');
  return `${source.trimEnd()}\n\n${suffix}`;
}
