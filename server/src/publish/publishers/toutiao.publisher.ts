import { Injectable } from '@nestjs/common';
import { PlatformAppService, type PlatformAppConfig } from '../../common/platform-app.service';
import { BasePublisher } from './base-publisher';
import type { PublishPayload, PublisherAccount } from '../publisher.interface';

/**
 * 今日头条（Toutiao）发布器骨架。
 *
 * ⚠️ 本文件是「骨架」：接口地址、鉴权字段、发布体字段均为占位实现，
 * 需要按「今日头条开放平台」真实文档补齐，或直接在
 *   系统设置 → 平台配置 → 今日头条 → 配置应用
 * 中填写覆盖（也可用环境变量 PLATFORM_TOUTIAO_* 注入）。
 *
 * 文档入口（以官方最新文档为准）：https://open.toutiao.com
 *   - 授权：OAuth2（apiMode='oauth'）
 *   - 发布：图文 / 文章接口（TODO 填 publishUrl）
 *   - 素材：图片上传接口（TODO 填 uploadUrl；不填则带图发布返回 NOT_SUPPORTED）
 *   - 数据回填：阅读 / 互动统计（TODO 填 statsUrl）
 *
 * 未配置开放平台接口时，基类会返回 APP_NOT_CONFIGURED 让任务转人工，
 * 不会伪造发布成功。
 */
@Injectable()
export class ToutiaoPublisher extends BasePublisher {
  readonly platform = 'toutiao';
  protected readonly apiBase = 'https://open.toutiao.com';
  /** 头条图文多为 JSON 提交；若官方要求 multipart 直传图片，改为 'multipart' */
  readonly uploadMode = 'json' as const;

  constructor(apps: PlatformAppService) {
    super(apps);
  }

  /** 鉴权：头条开放平台要求在 query 带 access_token（与 client_id） */
  protected authQuery(account: PublisherAccount, cfg: PlatformAppConfig): Record<string, string> {
    const cred = this.parseCredential(account.credential);
    const out: Record<string, string> = {};
    if (cred.token) out.access_token = cred.token;
    if (cfg.appId) out.client_id = cfg.appId;
    return out;
  }

  /**
   * 构造发布请求体。头条图文场景下为「标题 + 正文 + 配图」。
   * TODO(头条)：按官方字段名调整，例如 article / cover_images / image_list 等。
   */
  protected buildBody(payload: PublishPayload, _account: PublisherAccount, _cfg: PlatformAppConfig): any {
    const media = payload.assetUrls?.length ? payload.assetUrls : payload.assetKeys;
    return {
      title: payload.title,
      content: payload.body,
      ...(media?.length ? { image_list: media } : {}),
    };
  }
}
