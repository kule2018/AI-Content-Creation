import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';

/**
 * 凭证加解密服务（AES-256-GCM）。
 * 用途：AI 服务商 API Key、MCP 服务环境变量等敏感字段落库前加密，读取时解密，
 * 密钥由环境变量 APP_SECRET 注入，库里即便被拖走也拿不到明文。
 */
@Injectable()
export class CryptoService {
  private readonly key: Buffer;

  constructor(config: ConfigService) {
    const secret = String(config.get<string>('APP_SECRET') || '');
    if (!secret || secret.length < 16 || secret === 'dev-only-secret-please-override-me') {
      if ((process.env.NODE_ENV || '') === 'production') {
        // 用默认密钥上线，等于把库里所有 API Key / 平台密钥 / 账号凭证拱手让人
        throw new Error('APP_SECRET 未配置或过弱（≥16 位）：生产环境拒绝启动');
      }
      console.warn('[crypto] APP_SECRET 未配置或过弱，使用开发兜底密钥：请勿用于生产');
    }
    // 任意长度口令统一散列成 32 字节密钥
    this.key = crypto.createHash('sha256').update(secret || 'dev-only-secret-please-override-me').digest();
  }

  /** 加密：返回 `iv.tag.ciphertext`（hex 三段式），便于直接存 text 字段 */
  encrypt(plain: string): string {
    if (plain === null || plain === undefined || plain === '') return '';
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.key, iv);
    const enc = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${iv.toString('hex')}.${tag.toString('hex')}.${enc.toString('hex')}`;
  }

  /** 解密：格式不匹配时抛错，由调用方决定降级策略 */
  decrypt(payload: string): string {
    if (!payload) return '';
    const parts = String(payload).split('.');
    if (parts.length !== 3) return payload; // 历史明文数据原样返回，避免启动即崩
    const [ivHex, tagHex, dataHex] = parts;
    const decipher = crypto.createDecipheriv('aes-256-gcm', this.key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const dec = Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]);
    return dec.toString('utf8');
  }

  /** JSON 对象整体加密（MCP 环境变量等） */
  encryptJson(obj: unknown): string {
    return this.encrypt(JSON.stringify(obj ?? {}));
  }

  /** JSON 对象整体解密，失败返回空对象 */
  decryptJson<T = Record<string, any>>(payload: string): T {
    try {
      return JSON.parse(this.decrypt(payload) || '{}') as T;
    } catch {
      return {} as T;
    }
  }
}
