import { Injectable } from '@nestjs/common';
import { PlatformAppService, type PlatformAppConfig } from '../../common/platform-app.service';
import { BasePublisher } from './base-publisher';
import type { PublishPayload, PublisherAccount } from '../publisher.interface';

/**
 * 微博发布器。
 * 微博开放平台同样使用 access_token 作为 query 参数（/2/statuses/share.json）。
 */
@Injectable()
export class WeiboPublisher extends BasePublisher {
  readonly platform = 'weibo';
  protected readonly apiBase = 'https://api.weibo.com';
  /** 微博图片上传是 multipart 直传（/2/statuses/upload.json，form 字段 pic） */
  readonly uploadMode = 'multipart' as const;

  constructor(apps: PlatformAppService) {
    super(apps);
  }

  protected uploadFieldOf(): string {
    return 'pic';
  }

  protected uploadExtraFields(): Record<string, string> {
    return {};
  }

  protected authQuery(account: PublisherAccount, cfg: PlatformAppConfig): Record<string, string> {
    const cred = this.parseCredential(account.credential);
    const out: Record<string, string> = {};
    if (cred.token) out.access_token = cred.token;
    if (cfg.appId) out.client_id = cfg.appId;
    return out;
  }

  protected buildBody(payload: PublishPayload): any {
    return {
      status: `${payload.title}\n${payload.body}`.trim().slice(0, 2000),
    };
  }
}
