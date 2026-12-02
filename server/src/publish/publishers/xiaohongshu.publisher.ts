import { Injectable } from '@nestjs/common';
import { PlatformAppService } from '../../common/platform-app.service';
import { BasePublisher } from './base-publisher';
import type { PublishPayload } from '../publisher.interface';

/**
 * 小红书发布器。
 *
 * 小红书内容发布接口未完全对外开放（需商务合作 / 机构权限），
 * 因此：配置了 publishUrl 就走真实 HTTP；未配置时返回 APP_NOT_CONFIGURED 转人工，
 * 不再像旧版那样直接返回假的 xhs_* 内容 ID。
 * 不走任何绕过平台风控的私有协议。
 *
 * 素材：小红书的素材上传是 multipart 图片直传（form 字段 file），
 * 上传后拿到的 file_id 再放进 note 的 images 字段。
 */
@Injectable()
export class XiaohongshuPublisher extends BasePublisher {
  readonly platform = 'xiaohongshu';
  protected readonly apiBase = 'https://edith.xiaohongshu.com';
  readonly uploadMode = 'multipart' as const;

  constructor(apps: PlatformAppService) {
    super(apps);
  }

  protected uploadFieldOf(): string {
    return 'file';
  }

  protected uploadExtraFields(): Record<string, string> {
    return { biz_name: 'spectrum', scene: 'note' };
  }

  protected buildBody(payload: PublishPayload): any {
    return {
      title: payload.title,
      desc: payload.body,
      note_type: 'normal',
      images: payload.assetKeys,
    };
  }
}
