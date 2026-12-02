import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';
import { AiService } from '../ai/ai.service';
import { PageQueryDto, toPageResult, toSkipTake } from '../common/pagination';
import { PromptTemplate } from './entities/prompt-template.entity';
import { PromptTemplateVersion } from './entities/prompt-version.entity';
import { CreateTemplateDto, RenderDto, TestTemplateDto, UpdateTemplateDto } from './dto/prompt.dto';

/** {{变量}} 占位符，允许花括号内留空格 */
const PLACEHOLDER = /\{\{\s*([\w.-]+)\s*\}\}/g;

/**
 * Prompt 模板服务：模板 CRUD + 版本快照 + 变量渲染 + 挂模型试跑。
 * 模板本身不发起任何外部请求，只有显式调用 test() 才会走 AI 服务。
 */
@Injectable()
export class PromptService {
  constructor(
    @InjectRepository(PromptTemplate) private readonly tplRepo: Repository<PromptTemplate>,
    @InjectRepository(PromptTemplateVersion) private readonly verRepo: Repository<PromptTemplateVersion>,
    private readonly ai: AiService,
  ) {}

  /* ==================== 列表 / 详情 ==================== */

  async list(query: PageQueryDto & { scene?: string; platform?: string; status?: string }) {
    const qb = this.tplRepo.createQueryBuilder('t');
    if (query.keyword) {
      qb.andWhere(
        new Brackets((w) => {
          w.where('t.name LIKE :kw', { kw: `%${query.keyword}%` }).orWhere('t.code LIKE :kw', {
            kw: `%${query.keyword}%`,
          });
        }),
      );
    }
    if (query.scene) qb.andWhere('t.scene = :scene', { scene: query.scene });
    if (query.platform) qb.andWhere('t.platform = :platform', { platform: query.platform });
    if (query.status) qb.andWhere('t.status = :status', { status: query.status });
    const { skip, take } = toSkipTake(query);
    const [rows, total] = await qb.orderBy('t.id', 'DESC').skip(skip).take(take).getManyAndCount();
    return toPageResult(rows.map((r) => this.toView(r)), total, query);
  }

  /** 详情：模板 + 版本历史 */
  async detail(id: number) {
    const tpl = await this.tplRepo.findOne({ where: { id } });
    if (!tpl) throw new NotFoundException('模板不存在');
    const versions = await this.verRepo.find({ where: { templateId: id }, order: { version: 'DESC' } });
    return { ...this.toView(tpl), versions };
  }

  /* ==================== 写操作 ==================== */

  async create(dto: CreateTemplateDto) {
    const exists = await this.tplRepo.findOne({ where: { code: dto.code } });
    if (exists) throw new BadRequestException(`编码 ${dto.code} 已存在`);
    const variables = dto.variables?.length ? dto.variables : this.extractVariables(dto.content);
    const tpl = this.tplRepo.create({
      code: dto.code,
      name: dto.name,
      scene: dto.scene || 'body',
      platform: dto.platform || '*',
      content: dto.content,
      variables: JSON.stringify(variables),
      version: 1,
      status: dto.status || 'draft',
      createdBy: dto.createdBy,
    });
    const saved = await this.tplRepo.save(tpl);
    await this.verRepo.save(
      this.verRepo.create({
        templateId: saved.id,
        version: 1,
        content: saved.content,
        variables: saved.variables,
        changeNote: '初始版本',
        createdBy: dto.createdBy,
      }),
    );
    return this.toView(saved);
  }

  /**
   * 更新：只要正文发生变化就自动生成版本快照并递增版本号，
   * 保证「AI 辅助、人工修改」的过程可追溯。
   */
  async update(id: number, dto: UpdateTemplateDto) {
    const tpl = await this.tplRepo.findOne({ where: { id } });
    if (!tpl) throw new NotFoundException('模板不存在');

    const contentChanged = dto.content !== undefined && dto.content !== tpl.content;
    if (contentChanged && !dto.silent) {
      await this.verRepo.save(
        this.verRepo.create({
          templateId: tpl.id,
          version: tpl.version,
          content: tpl.content,
          variables: tpl.variables,
          changeNote: dto.changeNote || `修改前版本 v${tpl.version}`,
          createdBy: dto.createdBy,
        }),
      );
      tpl.version += 1;
    }

    if (dto.name !== undefined) tpl.name = dto.name;
    if (dto.scene !== undefined) tpl.scene = dto.scene;
    if (dto.platform !== undefined) tpl.platform = dto.platform;
    if (dto.content !== undefined) tpl.content = dto.content;
    if (dto.variables !== undefined) tpl.variables = JSON.stringify(dto.variables);
    else if (contentChanged) tpl.variables = JSON.stringify(this.extractVariables(tpl.content));
    if (dto.status !== undefined) tpl.status = dto.status;

    const saved = await this.tplRepo.save(tpl);
    return this.toView(saved);
  }

  async remove(id: number) {
    await this.verRepo.delete({ templateId: id });
    await this.tplRepo.delete(id);
    return { id };
  }

  /** 回滚到指定历史版本（回滚本身也会新增一条快照，不破坏时间线） */
  async rollback(id: number, versionId: number, operator?: string) {
    const tpl = await this.tplRepo.findOne({ where: { id } });
    if (!tpl) throw new NotFoundException('模板不存在');
    const target = await this.verRepo.findOne({ where: { id: versionId, templateId: id } });
    if (!target) throw new NotFoundException('版本不存在');

    await this.verRepo.save(
      this.verRepo.create({
        templateId: id,
        version: tpl.version,
        content: tpl.content,
        variables: tpl.variables,
        changeNote: `回滚前快照（将回到 v${target.version}）`,
        createdBy: operator,
      }),
    );
    tpl.version += 1;
    tpl.content = target.content;
    tpl.variables = target.variables;
    const saved = await this.tplRepo.save(tpl);
    return this.toView(saved);
  }

  /* ==================== 渲染 / 试跑 ==================== */

  /** 渲染模板：替换 {{变量}}，并列出缺失的必填项 */
  async render(dto: RenderDto) {
    let content = dto.content || '';
    let variables: any[] = [];
    if (dto.templateId) {
      const tpl = await this.tplRepo.findOne({ where: { id: dto.templateId } });
      if (!tpl) throw new NotFoundException('模板不存在');
      content = tpl.content;
      variables = this.parseVariables(tpl.variables);
    } else if (!content) {
      throw new BadRequestException('templateId 与 content 至少提供一个');
    }
    const values = { ...this.defaultValues(variables), ...(dto.variables || {}) };
    return this.doRender(content, variables, values);
  }

  /** 渲染 + 调模型试跑，返回渲染结果与模型输出 */
  async test(dto: TestTemplateDto) {
    const rendered = await this.render(dto);
    if (rendered.missing.length) {
      throw new BadRequestException(`缺少必填变量：${rendered.missing.join('、')}`);
    }
    const result = await this.ai.invoke(
      {
        modelId: dto.modelId,
        modelKey: dto.modelKey,
        prompt: rendered.content,
        params: dto.params,
      },
      { scene: 'prompt_test' },
    );
    return { rendered: rendered.content, ...result };
  }

  /* ==================== 工具 ==================== */

  /** 从正文里抽出所有 {{xxx}} 变量名（去重、保序） */
  extractVariables(content: string): { key: string; label: string; required: boolean }[] {
    const found = new Set<string>();
    let m: RegExpExecArray | null;
    PLACEHOLDER.lastIndex = 0;
    while ((m = PLACEHOLDER.exec(content || ''))) found.add(m[1]);
    return [...found].map((key) => ({ key, label: key, required: true }));
  }

  private doRender(content: string, variables: any[], values: Record<string, any>) {
    const missing: string[] = [];
    const requiredKeys = (variables || [])
      .filter((v) => v?.required !== false)
      .map((v) => v.key);
    for (const key of requiredKeys) {
      const v = values?.[key];
      if (v === undefined || v === null || v === '') missing.push(key);
    }
    const rendered = (content || '').replace(PLACEHOLDER, (_all, key: string) => {
      const v = values?.[key];
      return v === undefined || v === null || v === '' ? `{{${key}}}` : String(v);
    });
    return { content: rendered, missing };
  }

  private defaultValues(variables: any[]): Record<string, any> {
    const out: Record<string, any> = {};
    for (const v of variables || []) if (v?.defaultValue !== undefined) out[v.key] = v.defaultValue;
    return out;
  }

  private parseVariables(raw: string): any[] {
    try {
      const arr = JSON.parse(raw || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  private toView(t: PromptTemplate) {
    return {
      id: t.id,
      code: t.code,
      name: t.name,
      scene: t.scene,
      platform: t.platform,
      content: t.content,
      variables: this.parseVariables(t.variables),
      version: t.version,
      status: t.status,
      createdBy: t.createdBy,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
    };
  }
}
