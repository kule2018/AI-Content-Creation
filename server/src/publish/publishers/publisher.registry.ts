import { Injectable } from '@nestjs/common';
import type { PlatformPublisher } from '../publisher.interface';
import { XiaohongshuPublisher } from './xiaohongshu.publisher';
import { DouyinPublisher } from './douyin.publisher';
import { BilibiliPublisher } from './bilibili.publisher';
import { KuaishouPublisher } from './kuaishou.publisher';
import { WechatPublisher } from './wechat.publisher';
import { WeiboPublisher } from './weibo.publisher';
import { ToutiaoPublisher } from './toutiao.publisher';
import { ZhihuPublisher } from './zhihu.publisher';

/**
 * 平台发布器注册表（多平台统一接入）。
 * 新增平台：实现 PlatformPublisher → 在构造函数里加一行 → 调度层与前端零改动。
 *
 * 6 个内置发布器均为真实开放平台 HTTP 实现（继承 BasePublisher），
 * 是否可真实发布取决于「平台配置」里是否填了 appId / 发布接口：
 * 未配置时发布会返回 APP_NOT_CONFIGURED 并转人工，不做假成功。
 */
@Injectable()
export class PublisherRegistry {
  private readonly map = new Map<string, PlatformPublisher>();

  constructor(
    xiaohongshu: XiaohongshuPublisher,
    douyin: DouyinPublisher,
    bilibili: BilibiliPublisher,
    kuaishou: KuaishouPublisher,
    wechat: WechatPublisher,
    weibo: WeiboPublisher,
    toutiao: ToutiaoPublisher,
    zhihu: ZhihuPublisher,
  ) {
    [xiaohongshu, douyin, bilibili, kuaishou, wechat, weibo, toutiao, zhihu].forEach((p) => this.register(p));
  }

  register(publisher: PlatformPublisher): void {
    this.map.set(publisher.platform, publisher);
  }

  /** 注销平台（自定义平台停用 / 删除时调用） */
  unregister(platform: string): void {
    this.map.delete(platform);
  }

  /** 是否已注册该平台 */
  has(platform: string): boolean {
    return this.map.has(platform);
  }

  get(platform: string): PlatformPublisher | undefined {
    return this.map.get(platform);
  }

  /** 已接入的平台列表（前端下拉与提示用） */
  list(): string[] {
    return [...this.map.keys()];
  }
}
