import { Injectable } from '@nestjs/common';
import { PlatformAppService } from '../../common/platform-app.service';
import { BasePublisher } from './base-publisher';
import type { PublishPayload } from '../publisher.interface';

/**
 * B 站发布器（开放平台 / 创作中心开放接口）。
 * 真实调用：POST {publishUrl}（默认 member.bilibili.com/arcopen/fn/archive/add），
 * 凭证为 OAuth access_token，正文走 desc 字段。
 */
@Injectable()
export class BilibiliPublisher extends BasePublisher {
  readonly platform = 'bilibili';
  protected readonly apiBase = 'https://api.bilibili.com';
  /** B 站投稿先上传分P视频文件（multipart，form 字段 file） */
  readonly uploadMode = 'multipart' as const;

  constructor(apps: PlatformAppService) {
    super(apps);
  }

  protected uploadFieldOf(): string {
    return 'file';
  }

  protected uploadExtraFields(): Record<string, string> {
    return { name: 'file', profile: 'ugcfx/bup' };
  }

  protected buildBody(payload: PublishPayload): any {
    return {
      title: payload.title,
      desc: payload.body,
      tag: 'AI创作',
      copyright: 1,
      videos: payload.assetKeys,
    };
  }
}
