import { Controller, Get } from '@nestjs/common';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { Public } from './auth/decorators/public.decorator';

const execFileAsync = promisify(execFile);

/**
 * 健康检查：供容器探针与前端连通性探测使用（无需登录）。
 *
 * 除存活探测外，额外提供运行时能力探针：sharp（图片处理）、ffmpeg（视频转码）缺失时，
 * 相关接口会走 supported:false 降级路径，运维可以直接用 /api/health/capabilities 确认
 * 当前实例到底具备哪些能力，而不是等用户点按钮才发现降级。
 */
@Controller('health')
export class HealthController {
  @Public()
  @Get()
  check(): { status: string; time: string } {
    return { status: 'ok', time: new Date().toISOString() };
  }

  @Public()
  @Get('capabilities')
  async capabilities(): Promise<{
    node: string;
    sharp: { supported: boolean; libvips?: string; reason?: string };
    ffmpeg: { supported: boolean; version?: string; reason?: string };
    time: string;
  }> {
    return {
      node: process.version,
      sharp: this.probeSharp(),
      ffmpeg: await this.probeFfmpeg(),
      time: new Date().toISOString(),
    };
  }

  /** sharp 为可选依赖：缺失不算故障，只是图片派生 / 海报走降级 */
  private probeSharp(): { supported: boolean; libvips?: string; reason?: string } {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const sharp = require('sharp');
      return { supported: true, libvips: sharp?.versions?.vips };
    } catch {
      return {
        supported: false,
        reason: '未安装 sharp：多尺寸派生 / 模板海报接口返回 supported:false，可执行 npm i -w server sharp 安装',
      };
    }
  }

  /** ffmpeg 为系统可执行文件：不在 PATH 时视频转码走降级 */
  private async probeFfmpeg(): Promise<{ supported: boolean; version?: string; reason?: string }> {
    try {
      const { stdout } = await execFileAsync('ffmpeg', ['-version'], { timeout: 5000 });
      return { supported: true, version: String(stdout || '').split('\n')[0]?.trim() };
    } catch {
      return {
        supported: false,
        reason: '未安装 ffmpeg：视频转码接口返回 supported:false，请在镜像或宿主机安装 ffmpeg',
      };
    }
  }
}
