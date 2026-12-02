import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { dirname, join, resolve } from 'path';
import type { StorageAdapter, StoredObject } from './storage.adapter';

/**
 * 本地磁盘存储适配器（开发 / 单机部署）。
 * 文件落在 STORAGE_LOCAL_DIR（默认 ./uploads）下，键中的 / 映射为目录层级。
 */
export class LocalStorageAdapter implements StorageAdapter {
  private readonly root: string;

  constructor(root = './uploads') {
    this.root = resolve(root);
  }

  private pathOf(key: string): string {
    const safe = key.replace(/^[/\\]+/, '');
    const full = join(this.root, safe);
    // 防目录穿越
    if (!full.startsWith(this.root)) throw new Error('非法的存储键');
    return full;
  }

  async put(buf: Buffer, key: string): Promise<StoredObject> {
    const full = this.pathOf(key);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, buf);
    return { key, url: `/api/assets/raw?key=${encodeURIComponent(key)}` };
  }

  async get(key: string): Promise<Buffer> {
    return readFileSync(this.pathOf(key));
  }

  async remove(key: string): Promise<void> {
    const full = this.pathOf(key);
    if (existsSync(full)) rmSync(full, { force: true });
  }

  async exists(key: string): Promise<boolean> {
    return existsSync(this.pathOf(key));
  }
}
