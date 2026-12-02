import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';
import { CryptoService } from '../common/crypto.service';
import { PageQueryDto, toPageResult, toSkipTake } from '../common/pagination';
import { AiProvider } from './entities/ai-provider.entity';
import { AiModel } from './entities/ai-model.entity';
import { ImageGeneration } from './entities/image-generation.entity';
import { AiUsageService } from './ai-usage.service';
import {
  CreateModelDto,
  CreateProviderDto,
  EditImageDto,
  GenerateImageDto,
  GenerateImageResultDto,
  GenerateVideoDto,
  GenerateVideoResultDto,
  ImageGenerationQueryDto,
  InvokeResultDto,
  InvokeTextDto,
  ModelQueryDto,
  TtsDto,
  TtsResultDto,
  UpdateModelDto,
  UpdateProviderDto,
} from './dto/ai.dto';

/** 默认调用超时（毫秒），避免单个模型把请求线程拖死 */
const DEFAULT_TIMEOUT = 60_000;

/**
 * AI 能力服务：服务商与模型的登记、加密存储、连通性测试与文本调用。
 * 对外只暴露「有没有 Key」，绝不回传明文或密文。
 */
@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(
    @InjectRepository(AiProvider) private readonly providerRepo: Repository<AiProvider>,
    @InjectRepository(AiModel) private readonly modelRepo: Repository<AiModel>,
    @InjectRepository(ImageGeneration) private readonly imageGenRepo: Repository<ImageGeneration>,
    private readonly crypto: CryptoService,
    private readonly config: ConfigService,
    private readonly usage: AiUsageService,
  ) {}

  /* ==================== 服务商 ==================== */

  /** 服务商列表（脱敏） */
  async listProviders(): Promise<any[]> {
    const rows = await this.providerRepo.find({ order: { id: 'DESC' } });
    const counts = await this.modelRepo
      .createQueryBuilder('m')
      .select('m.providerId', 'providerId')
      .addSelect('COUNT(m.id)', 'cnt')
      .groupBy('m.providerId')
      .getRawMany<{ providerId: number; cnt: string }>();
    const map = new Map(counts.map((c) => [Number(c.providerId), Number(c.cnt)]));
    return rows.map((r) => this.toProviderView(r, map.get(r.id) ?? 0));
  }

  async createProvider(dto: CreateProviderDto): Promise<any> {
    const entity = this.providerRepo.create({
      name: dto.name,
      type: dto.type || 'openai',
      baseUrl: dto.baseUrl.replace(/\/+$/, ''),
      apiKey: this.crypto.encrypt(dto.apiKey || ''),
      status: dto.status || 'active',
      extra: dto.extra ? JSON.stringify(dto.extra) : null,
      remark: dto.remark,
    });
    const saved = await this.providerRepo.save(entity);
    return this.toProviderView(saved, 0);
  }

  async updateProvider(id: number, dto: UpdateProviderDto): Promise<any> {
    const provider = await this.providerRepo.findOne({ where: { id } });
    if (!provider) throw new NotFoundException('服务商不存在');
    if (dto.name !== undefined) provider.name = dto.name;
    if (dto.type !== undefined) provider.type = dto.type;
    if (dto.baseUrl !== undefined) provider.baseUrl = dto.baseUrl.replace(/\/+$/, '');
    // 只有显式传了 apiKey 才覆盖：前端留空表示「不修改」
    if (dto.apiKey) provider.apiKey = this.crypto.encrypt(dto.apiKey);
    if (dto.status !== undefined) provider.status = dto.status;
    if (dto.extra !== undefined) provider.extra = dto.extra ? JSON.stringify(dto.extra) : null;
    if (dto.remark !== undefined) provider.remark = dto.remark;
    const saved = await this.providerRepo.save(provider);
    return this.toProviderView(saved, await this.countModels(saved.id));
  }

  async removeProvider(id: number): Promise<{ id: number }> {
    const used = await this.countModels(id);
    if (used > 0) throw new BadRequestException(`该服务商下仍有 ${used} 个模型，请先移除模型`);
    await this.providerRepo.delete(id);
    return { id };
  }

  /* ==================== 模型 ==================== */

  async listModels(query: ModelQueryDto & PageQueryDto): Promise<any> {
    const qb = this.modelRepo.createQueryBuilder('m');
    if (query.keyword) {
      qb.andWhere(
        new Brackets((w) => {
          w.where('m.modelKey LIKE :kw', { kw: `%${query.keyword}%` }).orWhere('m.displayName LIKE :kw', {
            kw: `%${query.keyword}%`,
          });
        }),
      );
    }
    if (query.capability) qb.andWhere('m.capability = :cap', { cap: query.capability });
    if (query.providerId) qb.andWhere('m.providerId = :pid', { pid: query.providerId });
    const { skip, take } = toSkipTake(query as PageQueryDto);
    const [rows, total] = await qb.orderBy('m.id', 'DESC').skip(skip).take(take).getManyAndCount();

    const providers = await this.providerRepo.find();
    const pmap = new Map(providers.map((p) => [p.id, p.name]));
    return toPageResult(
      rows.map((r) => this.toModelView(r, pmap.get(r.providerId))),
      total,
      query as PageQueryDto,
    );
  }

  async createModel(dto: CreateModelDto): Promise<any> {
    const provider = await this.providerRepo.findOne({ where: { id: dto.providerId } });
    if (!provider) throw new NotFoundException('所属服务商不存在');
    const entity = this.modelRepo.create({
      providerId: dto.providerId,
      modelKey: dto.modelKey,
      displayName: dto.displayName || dto.modelKey,
      capability: dto.capability || 'text',
      maxTokens: dto.maxTokens ?? 4096,
      inputPrice: dto.inputPrice ?? 0,
      outputPrice: dto.outputPrice ?? 0,
      params: dto.params ? JSON.stringify(dto.params) : JSON.stringify({ temperature: 0.7 }),
      enabled: dto.enabled ?? true,
      remark: dto.remark,
    });
    const saved = await this.modelRepo.save(entity);
    return this.toModelView(saved, provider.name);
  }

  async updateModel(id: number, dto: UpdateModelDto): Promise<any> {
    const model = await this.modelRepo.findOne({ where: { id } });
    if (!model) throw new NotFoundException('模型不存在');
    if (dto.providerId !== undefined) model.providerId = dto.providerId;
    if (dto.modelKey !== undefined) model.modelKey = dto.modelKey;
    if (dto.displayName !== undefined) model.displayName = dto.displayName;
    if (dto.capability !== undefined) model.capability = dto.capability;
    if (dto.maxTokens !== undefined) model.maxTokens = dto.maxTokens;
    if (dto.inputPrice !== undefined) model.inputPrice = dto.inputPrice;
    if (dto.outputPrice !== undefined) model.outputPrice = dto.outputPrice;
    if (dto.params !== undefined) model.params = JSON.stringify(dto.params);
    if (dto.enabled !== undefined) model.enabled = dto.enabled;
    if (dto.remark !== undefined) model.remark = dto.remark;
    const saved = await this.modelRepo.save(model);
    const provider = await this.providerRepo.findOne({ where: { id: saved.providerId } });
    return this.toModelView(saved, provider?.name);
  }

  async removeModel(id: number): Promise<{ id: number }> {
    await this.modelRepo.delete(id);
    return { id };
  }

  /* ==================== 连通性测试 ==================== */

  /**
   * 测试服务商连通性：优先打 /models，失败再退化成最小 chat 请求。
   * 结果回写健康状态，前端「健康度」列直接读库。
   */
  async testProvider(id: number): Promise<{ ok: boolean; latencyMs: number; message: string; models?: string[] }> {
    const provider = await this.providerRepo.findOne({ where: { id } });
    if (!provider) throw new NotFoundException('服务商不存在');
    const started = Date.now();
    try {
      const result = await this.requestModels(provider);
      const latencyMs = Date.now() - started;
      await this.providerRepo.update(id, { status: 'active' });
      return { ok: true, latencyMs, message: '连通正常', models: result };
    } catch (err) {
      const latencyMs = Date.now() - started;
      this.logger.warn(`服务商[${provider.name}]连通性测试失败: ${(err as Error).message}`);
      return { ok: false, latencyMs, message: (err as Error).message };
    }
  }

  /** 测试单个模型：发一条极短 prompt，记录延迟与可用性 */
  async testModel(id: number): Promise<{ ok: boolean; latencyMs: number; message: string }> {
    const model = await this.modelRepo.findOne({ where: { id } });
    if (!model) throw new NotFoundException('模型不存在');
    try {
      const res = await this.invoke({ modelId: id, prompt: 'hi', params: { maxTokens: 16 } }, { scene: 'model_test' });
      await this.modelRepo.update(id, {
        status: 'healthy',
        latencyMs: res.latencyMs,
        lastCheckAt: new Date(),
      });
      return { ok: true, latencyMs: res.latencyMs, message: `返回正常（${res.content.slice(0, 40)}）` };
    } catch (err) {
      const message = (err as Error).message;
      await this.modelRepo.update(id, { status: 'down', lastCheckAt: new Date() });
      return { ok: false, latencyMs: 0, message };
    }
  }

  /* ==================== 文本调用 ==================== */

  /**
   * 文本生成统一入口，供 Prompt 试跑与后续内容生产复用。
   * @param dto modelId 或 modelKey + prompt + 覆盖参数
   */
  async invoke(
    dto: InvokeTextDto,
    ctx?: { teamId?: number; scene?: string; userId?: number; userName?: string },
  ): Promise<InvokeResultDto> {
    await this.usage.assertBudget(ctx?.teamId);
    const { model, provider } = await this.resolveModel(dto);
    const apiKey = this.crypto.decrypt(provider.apiKey);
    const params = { ...this.parseParams(model.params), ...(dto.params || {}) };
    const started = Date.now();

    if (provider.type === 'anthropic') {
      const body = {
        model: model.modelKey,
        max_tokens: params.maxTokens ?? model.maxTokens,
        temperature: params.temperature,
        messages: [{ role: 'user', content: dto.prompt }],
      };
      const json = await this.httpJson(`${provider.baseUrl}/messages`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify(body),
      });
      const text = (json?.content || []).map((c: any) => c.text || '').join('');
      const result: InvokeResultDto = {
        model: model.modelKey,
        content: text,
        latencyMs: Date.now() - started,
        usage: json?.usage,
        raw: json,
      };
      this.track(model, provider, result, ctx);
      return result;
    }

    // OpenAI 兼容协议（OpenAI / DeepSeek / GLM / 通义 / Moonshot / 自建中转）
    const body = {
      model: model.modelKey,
      messages: [{ role: 'user', content: dto.prompt }],
      temperature: params.temperature,
      top_p: params.topP,
      max_tokens: params.maxTokens ?? model.maxTokens,
      stream: false,
    };
    const json = await this.httpJson(`${provider.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body),
    });
    if (json?.error) throw new BadRequestException(json.error?.message || '模型返回错误');
    const result: InvokeResultDto = {
      model: model.modelKey,
      content: json?.choices?.[0]?.message?.content ?? '',
      latencyMs: Date.now() - started,
      usage: json?.usage,
      raw: json,
    };
    this.track(model, provider, result, ctx);
    return result;
  }

  /**
   * 文本向量化：取首个启用且 capability='embedding' 的模型，调用 OpenAI 兼容的 /embeddings 生成向量。
   * 无可用模型、调用失败或超时均返回 []（调用方据此降级为关键词匹配，不阻塞业务保存）。
   */
  async embed(texts: string[]): Promise<number[][]> {
    if (!texts?.length) return [];
    const model = await this.modelRepo.findOne({ where: { capability: 'embedding', enabled: true } });
    if (!model) return [];
    const provider = await this.providerRepo.findOne({ where: { id: model.providerId } });
    if (!provider) return [];
    try {
      const apiKey = this.crypto.decrypt(provider.apiKey);
      const json = await this.httpJson(`${provider.baseUrl}/embeddings`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ model: model.modelKey, input: texts }),
      });
      const data = Array.isArray(json?.data) ? json.data : [];
      return data
        .map((d: any) => (Array.isArray(d?.embedding) ? d.embedding : []))
        .filter((v: number[]) => v.length > 0);
    } catch (e) {
      this.logger.warn(`embedding 生成失败，降级为关键词匹配：${(e as Error)?.message}`);
      return [];
    }
  }

  /* ==================== 图像生成 ==================== */

  /**
   * 文生图（OpenAI 兼容 /images/generations）。
   * 优先用入参指定的模型，否则取首个启用且 capability='image' 的模型；
   * 无可用模型或服务商不支持时抛错，由调用方决定降级（不伪造图片）。
   */
  async generateImage(
    dto: GenerateImageDto,
    ctx?: { teamId?: number; userId?: number; userName?: string },
  ): Promise<GenerateImageResultDto> {
    await this.usage.assertBudget(ctx?.teamId);
    const { model, provider } = await this.resolveImageModel(dto);
    if (provider.type === 'anthropic') {
      throw new BadRequestException('Anthropic 暂不支持图像生成，请登记 OpenAI 兼容的图像模型');
    }
    const apiKey = this.crypto.decrypt(provider.apiKey);
    const started = Date.now();
    const body: Record<string, any> = {
      model: model.modelKey,
      prompt: dto.prompt,
      n: dto.n ?? 1,
      size: dto.size ?? '1024x1024',
      response_format: dto.responseFormat ?? 'url',
    };
    if (dto.negativePrompt) body.negative_prompt = dto.negativePrompt;
    if (dto.style) body.style = dto.style;
    if (dto.seed !== undefined && dto.seed !== null) body.seed = dto.seed;
    const json = await this.httpJson(`${provider.baseUrl}/images/generations`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body),
    });
    if (json?.error) throw new BadRequestException(json.error?.message || '图像模型返回错误');
    const data = Array.isArray(json?.data) ? json.data : [];
    const images = data.map((d: any) => ({
      url: d?.url,
      b64Json: d?.b64_json,
      revisedPrompt: d?.revised_prompt,
    }));
    const result: GenerateImageResultDto = {
      model: model.modelKey,
      images,
      latencyMs: Date.now() - started,
      raw: json,
    };
    void this.usage.record({
      teamId: ctx?.teamId,
      providerId: provider.id,
      modelKey: model.modelKey,
      scene: 'image',
      latencyMs: result.latencyMs,
      success: true,
      createdBy: ctx?.userName,
    });
    await this.persistImageGeneration(
      {
        mode: 'text2img',
        model: model.modelKey,
        prompt: dto.prompt,
        negativePrompt: dto.negativePrompt,
        size: dto.size,
        style: dto.style,
        seed: dto.seed,
        n: dto.n,
        images,
      },
      ctx,
    );
    return result;
  }

  /** 解析图像模型（未指定时取首个启用的 image 能力模型） */
  private async resolveImageModel(dto: GenerateImageDto): Promise<{ model: AiModel; provider: AiProvider }> {
    let model: AiModel | null = null;
    if (dto.modelId) model = await this.modelRepo.findOne({ where: { id: dto.modelId } });
    else if (dto.modelKey) model = await this.modelRepo.findOne({ where: { modelKey: dto.modelKey } });
    else model = await this.modelRepo.findOne({ where: { capability: 'image', enabled: true }, order: { id: 'ASC' } });
    if (!model) throw new NotFoundException('未找到可用的图像生成模型，请先登记 capability=image 的模型');
    if (!model.enabled) throw new BadRequestException(`模型 ${model.modelKey} 已停用`);
    const provider = await this.providerRepo.findOne({ where: { id: model.providerId } });
    if (!provider) throw new NotFoundException('模型所属服务商不存在');
    return { model, provider };
  }

  /* ==================== 图生图 ==================== */

  /** 图生图（OpenAI 兼容 /images/edits，multipart 上传原图） */
  async editImage(
    dto: EditImageDto,
    ctx?: { teamId?: number; userId?: number; userName?: string },
  ): Promise<GenerateImageResultDto> {
    await this.usage.assertBudget(ctx?.teamId);
    const { model, provider } = await this.resolveImageModel(dto);
    if (provider.type === 'anthropic') {
      throw new BadRequestException('Anthropic 暂不支持图像编辑，请登记 OpenAI 兼容的图像模型');
    }
    const apiKey = this.crypto.decrypt(provider.apiKey);
    const started = Date.now();
    const g: any = globalThis;
    if (typeof g.FormData !== 'function' || typeof g.Blob !== 'function') {
      throw new BadRequestException('当前 Node 运行时不支持 FormData/Blob，请升级到 Node 18+');
    }
    const form = new g.FormData();
    form.append('model', model.modelKey);
    form.append('prompt', dto.prompt);
    form.append('n', String(dto.n ?? 1));
    form.append('size', dto.size ?? '1024x1024');
    form.append('response_format', dto.responseFormat ?? 'url');
    if (dto.negativePrompt) form.append('negative_prompt', dto.negativePrompt);
    if (dto.style) form.append('style', dto.style);
    if (dto.seed !== undefined && dto.seed !== null) form.append('seed', String(dto.seed));
    const b64 = String(dto.imageBase64 || '').replace(/^data:[^;]+;base64,/, '');
    form.append('image', new g.Blob([Buffer.from(b64, 'base64')], { type: 'image/png' }), 'image.png');

    const json = await this.httpForm(`${provider.baseUrl}/images/edits`, apiKey, form);
    if (json?.error) throw new BadRequestException(json.error?.message || '图像编辑失败');
    const data = Array.isArray(json?.data) ? json.data : [];
    const images = data.map((d: any) => ({
      url: d?.url,
      b64Json: d?.b64_json,
      revisedPrompt: d?.revised_prompt,
    }));
    const result: GenerateImageResultDto = {
      model: model.modelKey,
      images,
      latencyMs: Date.now() - started,
      raw: json,
    };
    void this.usage.record({
      teamId: ctx?.teamId,
      providerId: provider.id,
      modelKey: model.modelKey,
      scene: 'image.edit',
      latencyMs: result.latencyMs,
      success: true,
      createdBy: ctx?.userName,
    });
    await this.persistImageGeneration(
      {
        mode: 'img2img',
        model: model.modelKey,
        prompt: dto.prompt,
        negativePrompt: dto.negativePrompt,
        size: dto.size,
        style: dto.style,
        seed: dto.seed,
        n: dto.n,
        images,
      },
      ctx,
    );
    return result;
  }

  /* ==================== 图片生成历史 ==================== */

  /** 生成历史列表（团队隔离） */
  async listImageGenerations(
    query: ImageGenerationQueryDto & { teamId?: number },
  ): Promise<{ list: any[]; total: number; page: number; pageSize: number }> {
    const qb = this.imageGenRepo.createQueryBuilder('g').orderBy('g.id', 'DESC');
    if (query.teamId) qb.andWhere('g.teamId = :tid', { tid: query.teamId });
    if (query.mode) qb.andWhere('g.mode = :mode', { mode: query.mode });
    if (query.keyword) qb.andWhere('g.prompt LIKE :kw', { kw: `%${query.keyword}%` });
    const { skip, take } = toSkipTake(query);
    const [rows, total] = await qb.skip(skip).take(take).getManyAndCount();
    return toPageResult(rows.map((r) => this.toImageGenerationView(r)), total, query);
  }

  /** 删除一条生成历史（团队隔离） */
  async removeImageGeneration(id: number, ctx?: { teamId?: number }): Promise<{ ok: boolean }> {
    const row = await this.imageGenRepo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('生成记录不存在');
    if (ctx?.teamId && row.teamId && Number(row.teamId) !== Number(ctx.teamId)) {
      throw new NotFoundException('生成记录不存在');
    }
    await this.imageGenRepo.delete(id);
    return { ok: true };
  }

  private toImageGenerationView(row: ImageGeneration): any {
    let images: any[] = [];
    try {
      images = row.images ? JSON.parse(row.images) : [];
    } catch {
      images = [];
    }
    return {
      id: row.id,
      teamId: row.teamId,
      mode: row.mode,
      model: row.model,
      prompt: row.prompt,
      negativePrompt: row.negativePrompt,
      size: row.size,
      style: row.style,
      seed: row.seed,
      n: row.n,
      images,
      createdBy: row.createdBy,
      createdAt: row.createdAt,
    };
  }

  /** 落库生成历史，失败仅告警，不影响主流程返回 */
  private async persistImageGeneration(
    data: {
      mode: string;
      model: string;
      prompt: string;
      negativePrompt?: string;
      size?: string;
      style?: string;
      seed?: number;
      n?: number;
      images: any[];
    },
    ctx?: { teamId?: number; userId?: number; userName?: string },
  ): Promise<void> {
    try {
      await this.imageGenRepo.save(
        this.imageGenRepo.create({
          teamId: ctx?.teamId ?? null,
          mode: data.mode,
          model: data.model,
          prompt: data.prompt,
          negativePrompt: data.negativePrompt ?? null,
          size: data.size ?? null,
          style: data.style ?? null,
          seed: data.seed ?? null,
          n: data.n ?? 1,
          images: JSON.stringify(data.images || []),
          createdBy: ctx?.userName ?? null,
          createdByUser: ctx?.userId ?? null,
        }),
      );
    } catch (e: any) {
      this.logger.warn(`图像生成历史写入失败（不影响主流程）：${e?.message || e}`);
    }
  }

  /* ==================== 文生视频 / 图生视频 ==================== */

  /** 视频生成（OpenAI Sora 兼容 /videos/generations；未配置视频模型时抛错） */
  async generateVideo(
    dto: GenerateVideoDto,
    ctx?: { teamId?: number; userId?: number; userName?: string },
  ): Promise<GenerateVideoResultDto> {
    await this.usage.assertBudget(ctx?.teamId);
    const { model, provider } = await this.resolveMediaModel(dto, 'video', '视频生成');
    if (provider.type === 'anthropic') throw new BadRequestException('Anthropic 暂不支持视频生成');
    const apiKey = this.crypto.decrypt(provider.apiKey);
    const started = Date.now();
    const body = {
      model: model.modelKey,
      prompt: dto.prompt,
      image_url: dto.imageUrl,
      duration: dto.duration,
      size: dto.size,
      ...(dto.params || {}),
    };
    const json = await this.httpJson(`${provider.baseUrl}/videos/generations`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body),
    });
    if (json?.error) throw new BadRequestException(json.error?.message || '视频模型返回错误');
    const data = Array.isArray(json?.data) ? json.data : [];
    const videos = data.map((d: any) => ({
      url: d?.url || d?.video_url,
      b64Json: d?.b64_json,
      coverUrl: d?.cover_url,
    }));
    const result: GenerateVideoResultDto = {
      model: model.modelKey,
      videos,
      latencyMs: Date.now() - started,
      raw: json,
    };
    void this.usage.record({
      teamId: ctx?.teamId,
      providerId: provider.id,
      modelKey: model.modelKey,
      scene: 'video',
      latencyMs: result.latencyMs,
      success: true,
      createdBy: ctx?.userName,
    });
    return result;
  }

  /**
   * 视频生成并回传二进制（供队列任务落库成可播放素材）。
   *
   * 产物形态优先级：b64_json → data URL → 远程 URL 下载。
   * 下载时若地址与服务商同源则带上 Authorization，兼容需要鉴权的私有对象存储；
   * 非 video/* 的 Content-Type 一律按 mp4 处理，避免入库后前端识别不出可播放类型。
   */
  async generateVideoBinary(
    dto: GenerateVideoDto,
    ctx?: { teamId?: number; userId?: number; userName?: string },
  ): Promise<{ buffer: Buffer; mimeType: string; model: string; coverUrl?: string; sourceUrl?: string }> {
    const result = await this.generateVideo(dto, ctx);
    const first = result.videos?.[0];
    if (!first) throw new BadRequestException('视频模型未返回任何视频内容');

    let buffer: Buffer | null = null;
    let mimeType = 'video/mp4';

    if (first.b64Json) {
      buffer = Buffer.from(first.b64Json, 'base64');
    } else if (first.url) {
      const dataUrl = /^data:([^;,]+)?(;base64)?,/.exec(first.url);
      if (dataUrl) {
        mimeType = dataUrl[1] || mimeType;
        buffer = Buffer.from(first.url.slice(dataUrl[0].length), dataUrl[2] ? 'base64' : 'utf8');
      } else {
        const { provider } = await this.resolveMediaModel(dto, 'video', '视频生成');
        const headers: Record<string, string> = {};
        if (first.url.startsWith(provider.baseUrl)) {
          headers.authorization = `Bearer ${this.crypto.decrypt(provider.apiKey)}`;
        }
        const downloaded = await this.httpBinary(first.url, headers);
        buffer = downloaded.buffer;
        mimeType = downloaded.mimeType || mimeType;
      }
    }

    if (!buffer?.length) throw new BadRequestException('视频模型未返回可下载的视频内容');
    if (!mimeType.startsWith('video/')) mimeType = 'video/mp4';

    return { buffer, mimeType, model: result.model, coverUrl: first.coverUrl, sourceUrl: first.url };
  }

  /* ==================== 语音合成（TTS） ==================== */

  /** 语音合成（OpenAI 兼容 /audio/speech），返回 base64 音频 */
  async synthesizeSpeech(
    dto: TtsDto,
    ctx?: { teamId?: number; userId?: number; userName?: string },
  ): Promise<TtsResultDto> {
    await this.usage.assertBudget(ctx?.teamId);
    const { model, provider } = await this.resolveMediaModel(dto, 'audio', '语音合成');
    if (provider.type === 'anthropic') throw new BadRequestException('Anthropic 暂不支持语音合成');
    const apiKey = this.crypto.decrypt(provider.apiKey);
    const started = Date.now();
    const fetchImpl: any = (globalThis as any).fetch;
    if (typeof fetchImpl !== 'function') throw new BadRequestException('当前 Node 运行时不支持 fetch');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT);
    try {
      const res = await fetchImpl(`${provider.baseUrl}/audio/speech`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: model.modelKey,
          input: dto.text,
          voice: dto.voice || 'alloy',
          response_format: dto.format || 'mp3',
          speed: dto.speed ? dto.speed / 100 : undefined,
        }),
        signal: controller.signal,
      });
      if (!res.ok) {
        const t = await res.text();
        throw new BadRequestException(`语音合成失败（HTTP ${res.status}）：${String(t).slice(0, 200)}`);
      }
      const buf = Buffer.from(await res.arrayBuffer());
      const result: TtsResultDto = {
        model: model.modelKey,
        mimeType: `audio/${dto.format || 'mp3'}`,
        audioBase64: buf.toString('base64'),
        latencyMs: Date.now() - started,
      };
      void this.usage.record({
        teamId: ctx?.teamId,
        providerId: provider.id,
        modelKey: model.modelKey,
        scene: 'tts',
        latencyMs: result.latencyMs,
        success: true,
        createdBy: ctx?.userName,
      });
      return result;
    } finally {
      clearTimeout(timer);
    }
  }

  /** multipart 表单请求（图生图用），超时与错误映射同 httpJson */
  private async httpForm(url: string, apiKey: string, form: any): Promise<any> {
    const fetchImpl: any = (globalThis as any).fetch;
    if (typeof fetchImpl !== 'function') throw new BadRequestException('当前 Node 运行时不支持 fetch');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT);
    try {
      const res = await fetchImpl(url, {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}` },
        body: form,
        signal: controller.signal,
      });
      const text = await res.text();
      let json: any = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }
      if (!res.ok) throw new BadRequestException(json?.error?.message || `图像接口返回 HTTP ${res.status}`);
      return json;
    } finally {
      clearTimeout(timer);
    }
  }

  /** 按指定能力解析模型（未指定时取首个启用的该能力模型） */
  private async resolveMediaModel(
    dto: { modelId?: number; modelKey?: string },
    capability: string,
    label: string,
  ): Promise<{ model: AiModel; provider: AiProvider }> {
    let model: AiModel | null = null;
    if (dto.modelId) model = await this.modelRepo.findOne({ where: { id: dto.modelId } });
    else if (dto.modelKey) model = await this.modelRepo.findOne({ where: { modelKey: dto.modelKey } });
    else model = await this.modelRepo.findOne({ where: { capability, enabled: true }, order: { id: 'ASC' } });
    if (!model) throw new NotFoundException(`未找到可用的${label}模型，请先登记 capability=${capability} 的模型`);
    if (!model.enabled) throw new BadRequestException(`模型 ${model.modelKey} 已停用`);
    const provider = await this.providerRepo.findOne({ where: { id: model.providerId } });
    if (!provider) throw new NotFoundException('模型所属服务商不存在');
    return { model, provider };
  }

  /**
   * 成本记账：token 用量 + 耗时落 `ai_usage_logs`。
   * 异步执行且内部兜底，账单写失败不影响生成结果。
   */
  private track(
    model: AiModel,
    provider: AiProvider,
    result: InvokeResultDto,
    ctx?: { teamId?: number; scene?: string; userId?: number; userName?: string },
  ): void {
    void this.usage.record({
      teamId: ctx?.teamId,
      providerId: provider.id,
      modelKey: model.modelKey,
      scene: ctx?.scene || 'invoke',
      usage: result.usage,
      latencyMs: result.latencyMs,
      success: true,
      createdBy: ctx?.userName,
    });
  }

  /* ==================== 内部工具 ==================== */

  private async resolveModel(dto: InvokeTextDto): Promise<{ model: AiModel; provider: AiProvider }> {
    let model: AiModel | null = null;
    if (dto.modelId) model = await this.modelRepo.findOne({ where: { id: dto.modelId } });
    else if (dto.modelKey) model = await this.modelRepo.findOne({ where: { modelKey: dto.modelKey } });
    if (!model) throw new NotFoundException('未找到可用模型，请先在「AI 模型配置」中登记');
    if (!model.enabled) throw new BadRequestException(`模型 ${model.modelKey} 已停用`);
    const provider = await this.providerRepo.findOne({ where: { id: model.providerId } });
    if (!provider) throw new NotFoundException('模型所属服务商不存在');
    return { model, provider };
  }

  /** GET /models 探测，返回模型标识列表（取不到就返回空数组，不算失败） */
  private async requestModels(provider: AiProvider): Promise<string[]> {
    if (provider.type === 'anthropic') {
      await this.httpJson(`${provider.baseUrl}/models`, {
        headers: {
          'x-api-key': this.crypto.decrypt(provider.apiKey),
          'anthropic-version': '2023-06-01',
        },
      });
      return [];
    }
    const json = await this.httpJson(`${provider.baseUrl}/models`, {
      headers: { authorization: `Bearer ${this.crypto.decrypt(provider.apiKey)}` },
    });
    const list = Array.isArray(json?.data) ? json.data : [];
    return list.map((m: any) => m.id || m.name).filter(Boolean);
  }

  /** 带超时的 JSON 请求，非 2xx 直接抛错，错误信息尽量带上服务端返回体 */
  private async httpJson(url: string, init: RequestInit & { body?: string } = {}): Promise<any> {
    const timeout = Number(this.config.get<string>('AI_HTTP_TIMEOUT') || DEFAULT_TIMEOUT);
    const res = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(timeout),
    } as RequestInit);
    const text = await res.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = { raw: text };
    }
    if (!res.ok) {
      const msg = json?.error?.message || json?.message || json?.raw || `HTTP ${res.status}`;
      throw new BadRequestException(`${msg}`.slice(0, 300));
    }
    return json;
  }

  /**
   * 带超时的二进制下载（视频 / 音频成片）。
   * 成片通常比 JSON 大得多，超时单独取 AI_MEDIA_DOWNLOAD_TIMEOUT，默认 3 倍于普通调用。
   */
  private async httpBinary(url: string, headers: Record<string, string> = {}): Promise<{ buffer: Buffer; mimeType?: string }> {
    const timeout = Number(this.config.get<string>('AI_MEDIA_DOWNLOAD_TIMEOUT') || DEFAULT_TIMEOUT * 3);
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(timeout) } as RequestInit);
    if (!res.ok) throw new BadRequestException(`成片下载失败：HTTP ${res.status}`);
    const buffer = Buffer.from(await res.arrayBuffer());
    const contentType = (res.headers as any)?.get?.('content-type') || '';
    return { buffer, mimeType: String(contentType).split(';')[0].trim() || undefined };
  }

  private parseParams(raw: string): Record<string, any> {
    try {
      return JSON.parse(raw || '{}');
    } catch {
      return {};
    }
  }

  private parseExtra(raw: string): Record<string, any> {
    try {
      return JSON.parse(raw || '{}');
    } catch {
      return {};
    }
  }

  private async countModels(providerId: number): Promise<number> {
    return this.modelRepo.count({ where: { providerId } });
  }

  private toProviderView(p: AiProvider, modelCount: number): any {
    return {
      id: p.id,
      name: p.name,
      type: p.type,
      baseUrl: p.baseUrl,
      hasKey: !!p.apiKey,
      status: p.status,
      extra: this.parseExtra(p.extra),
      remark: p.remark,
      modelCount,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    };
  }

  private toModelView(m: AiModel, providerName?: string): any {
    return {
      id: m.id,
      providerId: m.providerId,
      providerName: providerName || '-',
      modelKey: m.modelKey,
      displayName: m.displayName,
      capability: m.capability,
      maxTokens: m.maxTokens,
      inputPrice: Number(m.inputPrice || 0),
      outputPrice: Number(m.outputPrice || 0),
      params: this.parseParams(m.params),
      enabled: m.enabled,
      status: m.status,
      latencyMs: m.latencyMs,
      lastCheckAt: m.lastCheckAt,
      remark: m.remark,
      createdAt: m.createdAt,
      updatedAt: m.updatedAt,
    };
  }
}
