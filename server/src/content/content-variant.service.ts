import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Content } from './entities/content.entity';
import { GenerateVariantsDto, SaveVariantDto } from './dto/content.dto';
import {
  PLATFORM_VARIANT_RULES,
  appendVariantTags,
  normalizeVariantTags,
  type PlatformVariant,
  type PlatformVariantRule,
  variantRule,
} from './platform-variant.rules';
import { AiService } from '../ai/ai.service';
import { SensitiveWordService } from '../compliance/sensitive-word.service';
import { TeamsService } from '../auth/teams.service';
import { AuditService } from '../common/audit/audit.service';
import { assertTeam } from '../auth/tenant';
import type { RequestUser } from '../auth/jwt.strategy';

type Operator = { userId?: number; userName?: string };

/**
 * 一稿多平台差异化版本。
 *
 * 业务边界：
 *  - 变体落在 content.platformVariants（JSON），不改动原文，已审核内容的正文 / 修改率不受影响；
 *  - AI 只产出初稿，aiRaw 永久保留；人工修订后默认不再被重新生成覆盖；
 *  - 生成与保存都过同一份敏感词卡口，命中禁止级词的版本不落库；
 *  - 逐平台独立生成，单个平台模型失败或合规拦截不影响其余平台；
 *  - 发布时由 PublishService 按账号 platform 选版本，没生成的平台回退原文。
 */
@Injectable()
export class ContentVariantService {
  constructor(
    @InjectRepository(Content) private readonly repo: Repository<Content>,
    private readonly ai: AiService,
    private readonly words: SensitiveWordService,
    private readonly teams: TeamsService,
    private readonly audit: AuditService,
  ) {}

  /** 页面首屏：源内容 + 已有版本 + 平台规则（规则由服务端给，避免前后端两套口径） */
  async overview(contentId: number, user?: RequestUser) {
    const row = await this.load(contentId, user);
    return {
      contentId: row.id,
      title: row.title,
      body: row.body,
      tags: this.parseTags(row.tags),
      reviewStatus: row.reviewStatus,
      variants: this.parseVariants(row),
      rules: PLATFORM_VARIANT_RULES,
    };
  }

  /** 批量生成：返回逐平台的成功 / 跳过 / 失败明细，不做「一个失败全批回滚」 */
  async generate(contentId: number, dto: GenerateVariantsDto, operator?: Operator, user?: RequestUser) {
    const row = await this.load(contentId, user);
    const platforms = [
      ...new Set((dto.platforms || []).map((p) => String(p || '').trim().toLowerCase()).filter(Boolean)),
    ];
    if (!platforms.length) throw new BadRequestException('请至少选择一个目标平台');
    const invalid = platforms.filter((p) => !variantRule(p));
    if (invalid.length) throw new BadRequestException(`不支持的平台：${invalid.join('、')}`);

    const variants = this.parseVariants(row);
    const todo: { code: string; rule: PlatformVariantRule }[] = [];
    const skipped: { platform: string; reason: string }[] = [];
    for (const code of platforms) {
      const rule = variantRule(code)!;
      // 人工稿优先：未经明确覆盖不重新生成，避免 AI 悄悄覆盖人工修订
      if (variants[code]?.humanEdited && dto.overwrite !== true) {
        skipped.push({ platform: code, reason: '已有人工修订版本，未覆盖（可勾选覆盖人工修订）' });
        continue;
      }
      todo.push({ code, rule });
    }

    const settled = await Promise.allSettled(
      todo.map(async ({ code, rule }) => {
        const result = await this.ai.invoke(
          {
            modelId: dto.modelId,
            modelKey: dto.modelKey,
            prompt: this.buildPrompt(row, rule, dto.tone),
            params: { temperature: 0.75 },
          },
          {
            teamId: row.teamId ?? undefined,
            scene: 'content_variants',
            userId: operator?.userId,
            userName: operator?.userName,
          },
        );
        const parsed = this.parseJsonLoose(result.content) || {};
        const title = String(parsed.title || '').replace(/\s+/g, ' ').trim().slice(0, rule.titleMax);
        const body = String(parsed.body || '').trim();
        if (!title || !body) throw new Error('模型未返回完整的标题 / 正文，请更换模型或重试');

        const tags = normalizeVariantTags(
          Array.isArray(parsed.tags) && parsed.tags.length ? parsed.tags : this.parseTags(row.tags),
          rule,
        );
        const variant: PlatformVariant = {
          title,
          body,
          tags,
          aiRaw: { title, body, tags },
          humanEdited: false,
          model: result.model,
          generatedAt: new Date().toISOString(),
        };
        const check = await this.inspect(variant, row.teamId);
        if (check.blockedWords.length) {
          throw new Error(`命中合规禁用词：${check.blockedWords.join('、')}`);
        }
        variant.compliance = check.compliance;
        return { platform: code, variant };
      }),
    );

    const generated: { platform: string; variant: PlatformVariant }[] = [];
    const failures: { platform: string; reason: string }[] = [];
    settled.forEach((s, i) => {
      const { code } = todo[i];
      if (s.status === 'fulfilled') {
        variants[code] = s.value.variant;
        generated.push({ platform: code, variant: s.value.variant });
      } else {
        const reason = s.reason instanceof Error ? s.reason.message : String(s.reason);
        failures.push({ platform: code, reason });
      }
    });

    if (generated.length) {
      row.platformVariants = JSON.stringify(variants);
      await this.repo.save(row);
      await this.audit.record({
        userId: operator?.userId,
        userName: operator?.userName,
        action: 'content.variants.generate',
        targetType: 'content',
        targetId: row.id,
        detail: {
          platforms: generated.map((g) => g.platform),
          skipped: skipped.length,
          failures: failures.length,
          model: generated[0].variant.model,
        },
      });
    }

    return {
      contentId: row.id,
      generated,
      skipped,
      failures,
      variants,
      // 供前端预览发布时实际下发的正文（含话题拼接），与发布链路共用同一函数
      previews: generated.map((g) => ({
        platform: g.platform,
        body: appendVariantTags(g.variant.body, g.variant.tags, g.platform),
      })),
    };
  }

  /** 人工修订单个平台版本：标记 humanEdited，保留 AI 原稿，同样过合规卡口 */
  async save(contentId: number, platform: string, dto: SaveVariantDto, operator?: Operator, user?: RequestUser) {
    const row = await this.load(contentId, user);
    const code = String(platform || '').trim().toLowerCase();
    const rule = variantRule(code);
    if (!rule) throw new BadRequestException(`不支持的平台：${platform}`);

    const title = String(dto.title || '').replace(/\s+/g, ' ').trim().slice(0, rule.titleMax);
    const body = String(dto.body || '').trim();
    if (!title || !body) throw new BadRequestException('标题与正文不能为空');
    const tags = normalizeVariantTags(dto.tags || [], rule);

    const variants = this.parseVariants(row);
    const prev = variants[code];
    const variant: PlatformVariant = {
      title,
      body,
      tags,
      aiRaw: prev?.aiRaw ?? (prev ? { title: prev.title, body: prev.body, tags: prev.tags } : { title, body, tags }),
      humanEdited: true,
      model: prev?.model,
      generatedAt: prev?.generatedAt,
      updatedAt: new Date().toISOString(),
    };
    const check = await this.inspect(variant, row.teamId);
    if (check.blockedWords.length) {
      throw new BadRequestException(`内容命中合规禁用词：${check.blockedWords.join('、')}，请修改后再保存`);
    }
    variant.compliance = check.compliance;

    variants[code] = variant;
    row.platformVariants = JSON.stringify(variants);
    await this.repo.save(row);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'content.variants.save',
      targetType: 'content',
      targetId: row.id,
      detail: { platform: code, titleLength: title.length, bodyLength: body.length, tags },
    });
    return { platform: code, variant, variants };
  }

  /** 移除单个平台版本（发布时该平台自动回退原稿） */
  async remove(contentId: number, platform: string, operator?: Operator, user?: RequestUser) {
    const row = await this.load(contentId, user);
    const code = String(platform || '').trim().toLowerCase();
    const variants = this.parseVariants(row);
    if (!variants[code]) throw new NotFoundException('该平台尚无版本');
    delete variants[code];
    row.platformVariants = JSON.stringify(variants);
    await this.repo.save(row);
    await this.audit.record({
      userId: operator?.userId,
      userName: operator?.userName,
      action: 'content.variants.remove',
      targetType: 'content',
      targetId: row.id,
      detail: { platform: code },
    });
    return { contentId: row.id, platform: code, variants };
  }

  private async load(contentId: number, user?: RequestUser): Promise<Content> {
    const row = await this.repo.findOne({ where: { id: contentId } });
    if (!row) throw new NotFoundException('内容不存在');
    // 与内容详情一致：不能靠猜 ID 跨团队读写变体
    await assertTeam(user, row.teamId, this.teams, '无权查看其他团队的内容');
    if (row.reviewStatus === 'deleted') throw new BadRequestException('内容已在回收站，请先恢复');
    return row;
  }

  private parseVariants(row: Content): Record<string, PlatformVariant> {
    try {
      const parsed = row.platformVariants ? JSON.parse(row.platformVariants) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  private parseTags(raw?: string | null): string[] {
    try {
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.map((t) => String(t)) : [];
    } catch {
      return [];
    }
  }

  /** 生成 / 保存共用同一份敏感词缓存，命中 block 的版本不允许落库 */
  private async inspect(
    variant: PlatformVariant,
    teamId?: number,
  ): Promise<{ blockedWords: string[]; compliance: PlatformVariant['compliance'] }> {
    const scan = await this.words.scan(`${variant.title}\n${variant.body}`, { teamId: teamId ?? undefined });
    const blocked = [...new Set(scan.hits.filter((h) => h.action === 'block').map((h) => h.word))];
    const words = scan.action === 'block' && !blocked.length ? ['未知禁用词'] : blocked;
    return {
      blockedWords: scan.action === 'block' ? words : [],
      compliance: {
        action: scan.action,
        level: scan.level,
        words: [...new Set(scan.hits.map((h) => h.word))],
      },
    };
  }

  private buildPrompt(row: Content, rule: PlatformVariantRule, tone?: string): string {
    return [
      '你是资深社交媒体矩阵运营编辑，请把下面这条内容改写成适合指定平台单独发布的版本。',
      '',
      `目标平台：${rule.label}（${rule.code}）`,
      `平台文风：${rule.style}`,
      `标题不超过 ${rule.titleMax} 字；正文约 ${rule.bodyMin}~${rule.bodyMax} 字；话题标签 ${rule.tagsMin}~${rule.tagsMax} 个`,
      `话题写法参考：${rule.tagFormat}；标签只放在 tags 字段（不带 # 号），不要在正文里重复堆话题。`,
      `语气：${String(tone || '').trim() || '贴合平台读者习惯，自然不生硬'}`,
      '',
      '硬性要求：',
      '1. 保留原文的事实、观点与立场；不新增数据、奖项、引用、第三方评价或功效承诺；',
      '2. 不同平台的标题与开头必须明显不同，不要只是替换几个词；',
      '3. 只输出一个 JSON 对象，不要用 Markdown 代码块包裹，不要解释性文字；',
      '4. 字段："title"（标题）、"body"（正文，Markdown 分段）、"tags"（字符串数组）。',
      '',
      `原文标题：${row.title}`,
      `原文标签：${this.parseTags(row.tags).join('、') || '无'}`,
      '原文正文：',
      String(row.body || '').slice(0, 3000),
    ].join('\n');
  }

  /** 模型输出容错：兼容 ```json 代码块与前后解释性文字 */
  private parseJsonLoose(text: string): any | null {
    const raw = String(text || '').trim();
    if (!raw) return null;
    const candidates = [raw];
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced?.[1]) candidates.push(fenced[1].trim());
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start >= 0 && end > start) candidates.push(raw.slice(start, end + 1));
    for (const c of candidates) {
      try {
        const parsed = JSON.parse(c);
        if (parsed && typeof parsed === 'object') return parsed;
      } catch {
        /* 尝试下一种候选 */
      }
    }
    return null;
  }
}
