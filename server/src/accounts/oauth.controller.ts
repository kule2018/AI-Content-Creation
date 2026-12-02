import { Controller, Get, Logger, Query, Res } from '@nestjs/common';
import { OAuthService } from './oauth.service';
import { Public } from '../auth/decorators/public.decorator';

/**
 * OAuth 回调（浏览器直接跳转，不能挂 JWT 守卫）。
 *
 * 平台授权完成后会 302 到这个地址，这里校验 state / 换取令牌，
 * 然后重定向回前端账号页并带上 `oauth=success|failed`，由前端提示结果。
 * 失败原因放在 query 里只为提示用，不包含令牌等敏感信息。
 */
@Controller('accounts/oauth')
export class OAuthController {
  private readonly logger = new Logger(OAuthController.name);

  constructor(private readonly oauth: OAuthService) {}

  /** 平台回跳是浏览器直发、不带令牌，必须 @Public，否则整条授权链路 401 */
  @Public()
  @Get('callback')
  async callback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Query('error') error: string,
    @Query('error_description') errorDescription: string,
    @Res() res: any,
  ) {
    const web = process.env.WEB_BASE_URL || 'http://localhost:5173';
    const target = `${web}/accounts/list`;

    if (error) {
      return res.redirect(`${target}?oauth=denied&reason=${encodeURIComponent(errorDescription || error)}`);
    }

    try {
      const result = await this.oauth.callback(code, state);
      this.logger.log(`账号 #${result.account?.id} OAuth 回调处理成功`);
      return res.redirect(`${target}?oauth=success`);
    } catch (e: any) {
      const reason = e?.message || '授权失败';
      this.logger.warn(`OAuth 回调失败：${reason}`);
      return res.redirect(`${target}?oauth=failed&reason=${encodeURIComponent(reason)}`);
    }
  }
}
