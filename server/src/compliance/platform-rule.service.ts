import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PlatformRuleUpdate } from './entities/platform-rule-update.entity';

interface FeedItem {
  platform?: string;
  title?: string;
  summary?: string;
  url?: string;
  publishedAt?: string;
}

/**
 * 平台规则更新订阅（生产版）。
 *
 * 线上不允许把示例公告当真实公告展示：未配置 PLATFORM_RULE_FEED_URL 时
 * refresh() 只返回已入库数据并明确记录「未配置」，绝不写演示数据。
 * 数据源是返回 JSON 数组（或 { updates: [...] }）的 HTTP(S) 接口，
 * 由部署方把各平台官方公告 / 内部合规汇总接成该格式。
 *
 * 刷新按 (platform, title) 幂等 upsert：同一公告更新摘要与链接，不重复入库。
 */
@Injectable()
export class PlatformRuleService {
  private readonly logger = new Logger(PlatformRuleService.name);
  private lastSyncAt: Date | null = null;
  private lastCount = 0;
  private lastError: string | null = null;

  constructor(@InjectRepository(PlatformRuleUpdate) private readonly repo: Repository<PlatformRuleUpdate>) {}

  async list(): Promise<PlatformRuleUpdate[]> {
    return this.repo.find({ order: { publishedAt: 'DESC', id: 'DESC' } });
  }

  /** 给合规页展示订阅健康度：是否配置、最近同步结果。不回显含密钥的完整 URL。 */
  status() {
    const url = String(process.env.PLATFORM_RULE_FEED_URL || '').trim();
    return {
      configured: !!url,
      endpoint: url ? this.maskUrl(url) : null,
      lastSyncAt: this.lastSyncAt,
      lastCount: this.lastCount,
      lastError: this.lastError,
    };
  }

  /** 保持旧契约：返回规则列表（数组），失败也不抛错，避免定时任务 / 手工刷新把页面打挂 */
  async refresh(): Promise<PlatformRuleUpdate[]> {
    const url = String(process.env.PLATFORM_RULE_FEED_URL || '').trim();
    if (!url) {
      this.lastError = '未配置 PLATFORM_RULE_FEED_URL：不拉取也不写入示例公告';
      this.logger.warn(this.lastError);
      return this.list();
    }
    if (!/^https?:\/\//i.test(url)) {
      this.lastError = '公告源地址必须是 http(s) URL';
      this.logger.warn(this.lastError);
      return this.list();
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8_000);
      let resp: any;
      try {
        resp = await fetch(url, { signal: controller.signal, headers: { accept: 'application/json' } });
      } finally {
        clearTimeout(timer);
      }
      if (!resp?.ok) throw new Error(`公告源返回 HTTP ${resp?.status}`);
      const text = await resp.text();
      if (text.length > 256 * 1024) throw new Error('公告源响应超过 256KB');
      const json = JSON.parse(text);
      const items: FeedItem[] = Array.isArray(json)
        ? json
        : Array.isArray(json?.updates)
          ? json.updates
          : [];
      if (!items.length) throw new Error('公告源未返回规则条目');

      let saved = 0;
      for (const item of items.slice(0, 50)) {
        const platform = String(item?.platform || '').trim().toLowerCase().slice(0, 32);
        const title = String(item?.title || '').trim().slice(0, 255);
        if (!platform || !title) continue;

        const existing = await this.repo.findOne({ where: { platform, title } });
        const row = existing || this.repo.create({ platform, title });
        row.summary = String(item?.summary || '').slice(0, 2000) || null;
        row.url = this.safeUrl(item?.url);
        if (item?.publishedAt) {
          const d = new Date(item.publishedAt);
          if (!Number.isNaN(d.getTime())) row.publishedAt = d;
        }
        if (!row.publishedAt) row.publishedAt = new Date();
        await this.repo.save(row);
        saved += 1;
      }

      this.lastSyncAt = new Date();
      this.lastCount = saved;
      this.lastError = saved ? null : '公告源条目全部缺少 platform / title';
      this.logger.log(`平台规则同步完成：${saved} 条`);
    } catch (err: any) {
      this.lastError = err?.message || '公告源同步失败';
      this.logger.warn(`平台规则同步失败：${this.lastError}`);
    }
    return this.list();
  }

  private safeUrl(value: any): string | null {
    const s = String(value || '').trim();
    if (!s || !/^https?:\/\//i.test(s)) return null;
    return s.slice(0, 512);
  }

  private maskUrl(url: string): string {
    try {
      const u = new URL(url);
      return `${u.protocol}//${u.host}${u.pathname}`;
    } catch {
      return url;
    }
  }
}
