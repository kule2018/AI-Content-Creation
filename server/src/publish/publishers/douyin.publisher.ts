import { Injectable } from '@nestjs/common';
import { PlatformAppService } from '../../common/platform-app.service';
import { BasePublisher } from './base-publisher';
import type { PublishPayload, PublisherAccount } from '../publisher.interface';

/**
 * 抖音发布器（开放平台 https://open.douyin.com）。
 *
 * 真实调用：POST {publishUrl}（默认 /api/douyin/v1/video/create/），
 * 凭证需为 OAuth 返回的 JSON（access_token + open_id）。
 *
 * 素材上传（两步发布的第一步）：抖音开放平台要求 **multipart 二进制直传**
 * （POST /api/douyin/v1/video/upload_video/?open_id=xxx，form 字段 video），
 * 拿到 video_id 后再调 create。uploadUrl 在「平台配置」里填上传接口，未配置时明确返回 NOT_SUPPORTED。
 */
@Injectable()
export class DouyinPublisher extends BasePublisher {
  readonly platform = 'douyin';
  protected readonly apiBase = 'https://open.douyin.com';
  /** 抖音不接受「传 URL 让我们自己拉」，必须二进制上传 */
  readonly uploadMode = 'multipart' as const;

  constructor(apps: PlatformAppService) {
    super(apps);
  }

  /** 抖音上传接口的 form 字段：视频用 video，图文用 image */
  protected uploadFieldOf(type: string): string {
    return type === 'video' ? 'video' : 'image';
  }

  protected uploadExtraFields(type: string): Record<string, string> {
    return { type };
  }

  protected buildBody(payload: PublishPayload, account: PublisherAccount): any {
    const cred = this.parseCredential(account.credential);
    return {
      open_id: cred.openId || account.accountUid || undefined,
      title: payload.title,
      text: payload.body,
      video_id: payload.assetKeys[0],
      image_list: payload.assetKeys.slice(1),
    };
  }
}
