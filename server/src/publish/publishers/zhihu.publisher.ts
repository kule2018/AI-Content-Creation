import { Injectable } from '@nestjs/common';
import { PlatformAppService, type PlatformAppConfig } from '../../common/platform-app.service';
import { BasePublisher } from './base-publisher';
import type { PublishPayload, PublisherAccount } from '../publisher.interface';

/**
 * 知乎（Zhihu）发布器骨架。
 *
 * ⚠️ 知乎官方未开放内容发布 API（问答 / 文章均无公开写接口），
 * 真实自动发布通常依赖「已登录会话的 RPA / 自建自动化服务」。因此本适配器按
 * 「Cookie 会话 + 外部自动化服务」设计：
 *  - 在「系统设置 → 平台配置 → 知乎 → 配置应用」填写你自建的
 *    publishUrl / statsUrl（或环境变量 PLATFORM_ZHIHU_PUBLISH_URL / STATS_URL）；
 *  - 未配置 publishUrl 时发布返回 APP_NOT_CONFIGURED 转人工，不伪造成功。
 *
 * 若你已把「知乎」作为自定义平台手动接入，建议删除该自定义项，改用本内置平台
 * （内置平台不会被通用发布器覆盖，且支持「配置应用」）。
 */
@Injectable()
export class ZhihuPublisher extends BasePublisher {
  readonly platform = 'zhihu';
  protected readonly apiBase = 'https://www.zhihu.com';

  constructor(apps: PlatformAppService) {
    super(apps);
  }

  /**
   * 知乎走 Cookie 会话（RPA），鉴权靠请求头 Cookie（基类 parseCredential 已处理），
   * 无需在 query 追加 open_id / client_id。
   */
  protected authQuery(_account: PublisherAccount, _cfg: PlatformAppConfig): Record<string, string> {
    return {};
  }

  /**
   * 发布体：知乎文章 / 回答场景，标题 + 正文；图片按 URL 或素材键透传。
   * TODO(知乎)：按你的自建 RPA 服务契约调整字段名（如 article / answer / image_list）。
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
