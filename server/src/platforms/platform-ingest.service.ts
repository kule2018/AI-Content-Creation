import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CustomPlatform } from './entities/custom-platform.entity';
import { Account } from '../accounts/entities/account.entity';
import { EngagementComment } from '../engagement/entities/engagement-comment.entity';
import { EngagementSession } from '../engagement/entities/engagement-session.entity';
import { CryptoService } from '../common/crypto.service';

/**
 * 自定义平台「评论采集 / 私信收件」自动拉取服务。
 *
 * 设计要点：
 *  - 拉取地址由用户在「配置应用」里填写（commentFeedUrl / dmFeedUrl），平台不内置任何抓取实现，
 *    避免走私有协议绕过平台合规。
 *  - 拉取按「账号」维度落地：平台级 URL 仅定位数据源，真正的数据归属到某个矩阵账号下，
 *    因此必须传入 accountId（不传则自动取该平台第一个账号）。
 *  - 评论按 (platformCommentId, accountId) 去重；私信按 (platformUserId, accountId, platform) 去重，
 *    重复数据静默跳过，不更新已有记录（保留人工处理状态）。
 *  - 鉴权：URL 可附 client_id/client_secret（appId/appSecret 解密后注入），
 *    账号凭证按 authType 注入 Cookie 或 Bearer（account.credentialEncrypted 解密后读取）。
 *  - 可选自动拉取：设置环境变量 PLATFORM_INGEST_INTERVAL_MIN>0 后，进程内定时扫一遍所有已配置平台。
 */
@Injectable()
export class PlatformIngestService implements OnModuleInit {
  private readonly logger = new Logger('PlatformIngest');

  constructor(
    @InjectRepository(CustomPlatform) private readonly platforms: Repository<CustomPlatform>,
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    @InjectRepository(EngagementComment) private readonly comments: Repository<EngagementComment>,
    @InjectRepository(EngagementSession) private readonly sessions: Repository<EngagementSession>,
    private readonly crypto: CryptoService,
  ) {}

  onModuleInit() {
    const min = Number(process.env.PLATFORM_INGEST_INTERVAL_MIN || '0');
    if (min > 0) {
      this.logger.log(`自动拉取已开启，每 ${min} 分钟扫描一次自定义平台的评论/私信接口`);
      setInterval(() => void this.pullAll(), Math.max(1, min) * 60_000).unref?.();
    }
  }

  /** 定时任务入口：拉取所有配置了拉取接口、且存在账号的自定义平台 */
  async pullAll() {
    const rows = await this.platforms.find({ where: { enabled: true } });
    for (const row of rows) {
      if (row.commentFeedUrl) {
        await this.pullComments(row.code).catch((e) => this.logger.warn(`[${row.code}] 评论拉取失败: ${e?.message}`));
      }
      if (row.dmFeedUrl) {
        await this.pullDMs(row.code).catch((e) => this.logger.warn(`[${row.code}] 私信拉取失败: ${e?.message}`));
      }
    }
  }

  /** 拉取评论：按账号维度入库，自动去重 */
  async pullComments(code: string, accountId?: number) {
    const { row, account } = await this.resolve(code, accountId, 'commentFeedUrl');
    const items = await this.fetchItems(row.commentFeedUrl as string, row, account);
    let created = 0;
    let skipped = 0;
    for (const it of items) {
      const pid = String(it.platformCommentId ?? it.commentId ?? it.id ?? '').trim();
      const text = String(it.contentText ?? it.content ?? it.text ?? '').trim();
      if (!text) {
        skipped++;
        continue;
      }
      if (pid) {
        const exist = await this.comments.findOne({ where: { platformCommentId: pid, accountId: account.id } });
        if (exist) {
          skipped++;
          continue;
        }
      }
      await this.comments.save(
        this.comments.create({
          teamId: account.teamId ?? null,
          accountId: account.id,
          platform: row.code,
          platformCommentId: pid || null,
          contentText: text,
          authorName: it.authorName ?? it.author ?? null,
          sourceContentId: it.sourceContentId ?? null,
          intent: it.intent ?? null,
          riskLevel: it.riskLevel ?? 'low',
          decision: it.decision ?? 'review',
          replied: false,
        }),
      );
      created++;
    }
    return { platform: row.code, accountId: account.id, fetched: items.length, created, skipped };
  }

  /** 拉取私信会话：按账号 + 平台用户去重入库 */
  async pullDMs(code: string, accountId?: number) {
    const { row, account } = await this.resolve(code, accountId, 'dmFeedUrl');
    const items = await this.fetchItems(row.dmFeedUrl as string, row, account);
    let created = 0;
    let skipped = 0;
    for (const it of items) {
      const puid = String(it.platformUserId ?? it.userId ?? it.uid ?? it.id ?? '').trim();
      if (!puid) {
        skipped++;
        continue;
      }
      const exist = await this.sessions.findOne({
        where: { accountId: account.id, platform: row.code, platformUserId: puid },
      });
      if (exist) {
        skipped++;
        continue;
      }
      await this.sessions.save(
        this.sessions.create({
          teamId: account.teamId ?? null,
          accountId: account.id,
          platform: row.code,
          platformUserId: puid,
          userNick: it.userNick ?? it.nick ?? it.nickname ?? null,
          status: it.status ?? 'open',
          unread: it.unread ?? 0,
          sourceCommentId: it.sourceCommentId ?? null,
          sourceContentId: it.sourceContentId ?? null,
          lastMessageAt: it.lastMessageAt ? new Date(it.lastMessageAt) : null,
        }),
      );
      created++;
    }
    return { platform: row.code, accountId: account.id, fetched: items.length, created, skipped };
  }

  /** 解析平台与账号：校验拉取地址已配置，并选定落地账号 */
  private async resolve(code: string, accountId: number | undefined, field: 'commentFeedUrl' | 'dmFeedUrl') {
    const row = await this.platforms.findOne({ where: { code } });
    if (!row) throw new NotFoundException('平台不存在');
    const url = (row as any)[field]?.trim();
    if (!url) {
      throw new BadRequestException(`平台「${row.label}」未配置拉取接口（${field}）`);
    }
    let account: Account | null;
    if (accountId) {
      account = await this.accounts.findOne({ where: { id: Number(accountId) } });
      if (!account) throw new NotFoundException('账号不存在');
    } else {
      account = await this.accounts.findOne({ where: { platform: code }, order: { id: 'ASC' } });
      if (!account) {
        throw new BadRequestException(`该平台还没有账号，无法拉取（请先在账号管理新增「${row.label}」账号）`);
      }
    }
    return { row, account };
  }

  /** 发起拉取请求并返回标准化数组 */
  private async fetchItems(url: string, row: CustomPlatform, account: Account): Promise<any[]> {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new BadRequestException(`拉取地址非法：${url}`);
    }
    // appId / appSecret 解密后作为查询参数下发（自建数据中台通常用此方式鉴权）
    if (row.appId) parsed.searchParams.set('client_id', row.appId);
    const secret = row.appSecret ? this.crypto.decrypt(row.appSecret) : '';
    if (secret) parsed.searchParams.set('client_secret', secret);
    parsed.searchParams.set('accountId', String(account.id));
    parsed.searchParams.set('limit', '100');

    const headers: Record<string, string> = { Accept: 'application/json' };
    // 账号凭证按鉴权类型注入
    const cred = this.crypto.decryptJson(account.credentialEncrypted || '');
    if (account.authType === 'cookie') {
      const cookie = cred.cookie || cred.cookies || cred.session;
      if (cookie) headers['Cookie'] = String(cookie);
    } else if (cred.accessToken || cred.token) {
      headers['Authorization'] = `Bearer ${cred.accessToken || cred.token}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const res = await fetch(parsed.toString(), { method: 'GET', headers, signal: controller.signal });
      if (!res.ok) {
        throw new BadRequestException(`拉取接口返回 ${res.status} ${res.statusText}`);
      }
      const data: any = await res.json();
      const items = Array.isArray(data) ? data : data?.items ?? data?.data ?? data?.list ?? [];
      if (!Array.isArray(items)) {
        throw new BadRequestException('拉取接口返回结构异常：期望数组或 { items: [...] }');
      }
      return items;
    } finally {
      clearTimeout(timer);
    }
  }
}
