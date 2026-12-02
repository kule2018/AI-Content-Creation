import type { StorageAdapter, StoredObject } from './storage.adapter';

/**
 * S3 / MinIO 存储适配器。
 *
 * SDK 走运行时 require：未安装 @aws-sdk/client-s3 时不阻塞启动与编译，
 * 真正调用到 S3 时再给出明确提示，便于按需引入这个较重的依赖。
 *   安装：npm i @aws-sdk/client-s3，并配置 STORAGE_DRIVER=s3
 */
export class S3StorageAdapter implements StorageAdapter {
  constructor(
    private readonly bucket: string,
    private readonly region = 'us-east-1',
    private readonly endpoint?: string,
    private readonly forcePathStyle = false,
  ) {}

  /** 运行时加载 S3 SDK（缺失时给出可执行的修复提示） */
  private sdk(): any {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      return require('@aws-sdk/client-s3');
    } catch {
      throw new Error('未安装 S3 依赖，请执行：npm i @aws-sdk/client-s3（或改用 STORAGE_DRIVER=local）');
    }
  }

  private client(): any {
    const mod = this.sdk();
    return new mod.S3Client({
      region: this.region,
      endpoint: this.endpoint || undefined,
      forcePathStyle: this.forcePathStyle,
    });
  }

  async put(buf: Buffer, key: string, contentType?: string): Promise<StoredObject> {
    const mod = this.sdk();
    await this.client().send(
      new mod.PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: buf,
        ContentType: contentType || 'application/octet-stream',
      }),
    );
    return { key, url: this.publicUrl(key) };
  }

  async get(key: string): Promise<Buffer> {
    const mod = this.sdk();
    const res: any = await this.client().send(new mod.GetObjectCommand({ Bucket: this.bucket, Key: key }));
    const chunks: Buffer[] = [];
    for await (const chunk of res.Body) chunks.push(Buffer.from(chunk));
    return Buffer.concat(chunks);
  }

  async remove(key: string): Promise<void> {
    const mod = this.sdk();
    await this.client().send(new mod.DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  async exists(key: string): Promise<boolean> {
    const mod = this.sdk();
    try {
      await this.client().send(new mod.HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return true;
    } catch {
      return false;
    }
  }

  private publicUrl(key: string): string {
    if (this.endpoint) return `${this.endpoint.replace(/\/+$/, '')}/${this.bucket}/${key}`;
    return `https://${this.bucket}.s3.${this.region}.amazonaws.com/${key}`;
  }
}
