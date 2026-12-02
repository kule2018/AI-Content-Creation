import { Module } from '@nestjs/common';
import { RenderService } from './render.service';
import { AssetsModule } from '../assets/assets.module';

/**
 * 渲染模块：数字人合成、批量混剪等需要 ffmpeg 的「真产物」能力。
 * 素材读取复用素材中心的二进制直读通道（内网 / 离线环境同样可用）。
 */
@Module({
  imports: [AssetsModule],
  providers: [RenderService],
  exports: [RenderService],
})
export class RenderModule {}
