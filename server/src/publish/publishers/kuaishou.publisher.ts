import { Injectable } from '@nestjs/common';
import { PlatformAppService } from '../../common/platform-app.service';
import { BasePublisher } from './base-publisher';
import type { PublishPayload } from '../publisher.interface';

/** 快手发布器（开放平台 https://open.kuaishou.com）。 */
@Injectable()
export class KuaishouPublisher extends BasePublisher {
  readonly platform = 'kuaishou';
  protected readonly apiBase = 'https://open.kuaishou.com';
  /** 快手素材上传是 multipart 直传（form 字段 photo） */
  readonly uploadMode = 'multipart' as const;

  constructor(apps: PlatformAppService) {
    super(apps);
  }

  protected uploadFieldOf(): string {
    return 'photo';
  }

  protected uploadExtraFields(type: string): Record<string, string> {
    return { type: type === 'video' ? 'video' : 'image' };
  }

  protected buildBody(payload: PublishPayload): any {
    return {
      caption: `${payload.title}\n${payload.body}`.trim(),
      photo_id: payload.assetKeys[0],
      cover: payload.assetKeys[1],
    };
  }
}
