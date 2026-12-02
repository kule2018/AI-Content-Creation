/** 上传结果 */
export interface StoredObject {
  /** 对象存储键 */
  key: string;
  /** 可直接访问的 URL（本地驱动为相对路径） */
  url?: string;
}

/**
 * 对象存储适配器接口。
 * 业务层只依赖这个接口：本地磁盘用于开发，S3 / MinIO 用于生产，切换只改环境变量。
 */
export interface StorageAdapter {
  /** 写入对象 */
  put(buf: Buffer, key: string, contentType?: string): Promise<StoredObject>;
  /** 读取对象 */
  get(key: string): Promise<Buffer>;
  /** 删除对象（不存在时不报错） */
  remove(key: string): Promise<void>;
  /** 是否存在 */
  exists(key: string): Promise<boolean>;
}
