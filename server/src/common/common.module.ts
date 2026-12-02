import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CryptoService } from './crypto.service';
import { PlatformAppService } from './platform-app.service';
import { SystemConfig } from '../compliance/entities/system-config.entity';

/**
 * 全局公共模块：凭证加解密、平台开放平台配置等无状态工具，注册一次全站可用。
 * 平台配置放在这里，是为了让发布器、账号授权、数据回填三处共用同一份配置来源，
 * 避免各模块各自读环境变量导致行为漂移。
 */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([SystemConfig])],
  providers: [CryptoService, PlatformAppService],
  exports: [CryptoService, PlatformAppService],
})
export class CommonModule {}
