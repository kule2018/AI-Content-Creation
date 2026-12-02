import { Injectable } from '@nestjs/common';
import { PlatformAppService, type PlatformAppConfig } from '../../common/platform-app.service';
import { BasePublisher } from './base-publisher';
import type { PublishPayload, PublisherAccount } from '../publisher.interface';

/**
 * 微信（公众号 / 视频号）发布器。
 * 微信接口用 `access_token` 作为 query 参数而非 Bearer 头，因此覆盖 authQuery。
 */
@Injectable()
export class WechatPublisher extends BasePublisher {
  readonly platform = 'wechat';
  protected readonly apiBase = 'https://api.weixin.qq.com';
  /** 公众号永久素材接口是 multipart 直传（/cgi-bin/material/add_material） */
  readonly uploadMode = 'multipart' as const;

  constructor(apps: PlatformAppService) {
    super(apps);
  }

  /** 微信素材接口字段固定为 media，素材类型放在 query / 额外字段 type */
  protected uploadFieldOf(): string {
    return 'media';
  }

  protected uploadExtraFields(type: string): Record<string, string> {
    return { type: type === 'video' ? 'video' : 'image', description: '{}' };
  }

  protected authQuery(account: PublisherAccount, cfg: PlatformAppConfig): Record<string, string> {
    const cred = this.parseCredential(account.credential);
    const out: Record<string, string> = {};
    if (cred.token) out.access_token = cred.token;
    // 公众号接口需 appid + secret 换 token 后调用；已配置时一并带上便于网关校验
    if (cfg.appId) out.appid = cfg.appId;
    return out;
  }

  protected buildBody(payload: PublishPayload): any {
    return {
      title: payload.title,
      content: payload.body,
      thumb_media_id: payload.assetKeys[0],
    };
  }
}
