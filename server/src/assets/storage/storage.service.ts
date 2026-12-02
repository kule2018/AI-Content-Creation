import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { extname } from 'path';
import type { StorageAdapter, StoredObject } from './storage.adapter';
import { LocalStorageAdapter } from './local.adapter';
import { S3StorageAdapter } from './s3.adapter';

/**
 * 存储门面：按 STORAGE_DRIVER 选择适配器，并统一生成存储键。
 * 业务层只调用 put / get / remove，不感知底层是本地磁盘还是 S3/MinIO。
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly adapter: StorageAdapter;

  private readonly driver: string;
  private readonly s3Endpoint?: string;
  private readonly s3Bucket: string;
  private readonly s3Region: string;
  private readonly forcePathStyle: boolean;
  private readonly publicBase: string;

  constructor(config: ConfigService) {
    this.driver = (config.get<string>('STORAGE_DRIVER') || 'local').toLowerCase();
    this.s3Bucket = config.get<string>('S3_BUCKET') || 'ai-social-matrix';
    this.s3Region = config.get<string>('S3_REGION') || 'us-east-1';
    this.s3Endpoint = config.get<string>('S3_ENDPOINT') || undefined;
    this.forcePathStyle = (config.get<string>('S3_FORCE_PATH_STYLE') || 'false') === 'true';
    this.publicBase = (config.get<string>('APP_PUBLIC_URL') || 'http://localhost:3000').replace(/\/+$/, '');
    if (this.driver === 's3') {
      this.adapter = new S3StorageAdapter(
        this.s3Bucket,
        this.s3Region,
        this.s3Endpoint,
        (config.get<string>('S3_FORCE_PATH_STYLE') || 'false') === 'true',
      );
    } else {
      this.adapter = new LocalStorageAdapter(config.get<string>('STORAGE_LOCAL_DIR') || './uploads');
    }
    this.logger.log(`对象存储驱动：${this.driver}`);
  }

  /** 生成存储键：assets/2026/10/{uuid}.{ext}，避免同目录文件过多 */
  keyOf(originalName: string, prefix = 'assets'): string {
    const now = new Date();
    const ym = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}`;
    const ext = (extname(originalName || '') || '').replace(/[^a-zA-Z0-9.]/g, '').slice(0, 12);
    return `${prefix}/${ym}/${randomUUID()}${ext}`;
  }

  put(buf: Buffer, key: string, contentType?: string): Promise<StoredObject> {
    return this.adapter.put(buf, key, contentType);
  }

  get(key: string): Promise<Buffer> {
    return this.adapter.get(key);
  }

  remove(key: string): Promise<void> {
    return this.adapter.remove(key);
  }

  exists(key: string): Promise<boolean> {
    return this.adapter.exists(key);
  }

  /**
   * 冷存储搬迁：把对象从热层挪到冷层，返回新的存储键。
   * - 本地驱动：把文件移动到 `cold/` 前缀目录（真实搬运，证明分层可用）；
   * - S3 驱动：交由桶生命周期策略处理物理降本，这里只更新逻辑分层（返回原键，不丢数据）。
   * 读取/删除失败均安全降级，不影响上层策略执行。
   */
  async relocateToCold(key: string): Promise<string> {
    if (this.driver !== 'local') return key;
    try {
      const buf = await this.adapter.get(key);
      const newKey = `cold/${key}`;
      await this.adapter.put(buf, newKey);
      await this.adapter.remove(key).catch(() => undefined);
      return newKey;
    } catch (e: any) {
      this.logger.warn(`冷存储搬迁失败（保留原对象）：${key} - ${e?.message || e}`);
      return key;
    }
  }

  /**
   * 平台可拉取的绝对 URL：发布前把素材交给平台时使用。
   * - 本地驱动：用 APP_PUBLIC_URL 拼 /api/assets/raw?key=（该端点已设为对外公开，见 AssetsController）；
   * - S3 驱动：返回公网或 endpoint 形式 URL（桶需公开或配合 CDN，否则平台仍拉不到）。
   */
  publicUrl(key: string): string {
    if (this.driver === 's3') {
      if (this.s3Endpoint) return `${this.s3Endpoint.replace(/\/+$/, '')}/${this.s3Bucket}/${key}`;
      return `https://${this.s3Bucket}.s3.${this.s3Region}.amazonaws.com/${key}`;
    }
    return `${this.publicBase}/api/assets/raw?key=${encodeURIComponent(key)}`;
  }
}
