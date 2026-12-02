import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AssetsService } from './assets.service';
import { AssetsController } from './assets.controller';
import { StorageService } from './storage/storage.service';
import { Asset } from './entities/asset.entity';
import { AssetVersion } from './entities/asset-version.entity';
import { AuthModule } from '../auth/auth.module';
import { SettingsModule } from '../settings/settings.module';

/** 素材中心模块：资产库、对象存储适配、版本与平台适配预处理。 */
@Module({
  imports: [TypeOrmModule.forFeature([Asset, AssetVersion]), AuthModule, SettingsModule],
  controllers: [AssetsController],
  providers: [AssetsService, StorageService],
  exports: [AssetsService, StorageService],
})
export class AssetsModule {}
