import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SystemConfig } from './entities/system-config.entity';

/**
 * 系统键值配置：供合规开关（如 AI 生成内容标识）等使用。
 * 读取不存在的 key 时回退调用方传入的默认值，避免前端因缺数据而报错。
 */
@Injectable()
export class ConfigService {
  constructor(@InjectRepository(SystemConfig) private readonly repo: Repository<SystemConfig>) {}

  async get(key: string, fallback: any = null): Promise<any> {
    const row = await this.repo.findOne({ where: { key } });
    if (!row) return fallback;
    try {
      return JSON.parse(row.value);
    } catch {
      return row.value;
    }
  }

  async set(key: string, value: any, description?: string | null): Promise<any> {
    const raw = typeof value === 'string' ? value : JSON.stringify(value);
    const row = await this.repo.findOne({ where: { key } });
    if (row) {
      row.value = raw;
      if (description !== undefined) row.description = description;
    } else {
      await this.repo.save(this.repo.create({ key, value: raw, description: description ?? null }));
    }
    return this.get(key);
  }
}
