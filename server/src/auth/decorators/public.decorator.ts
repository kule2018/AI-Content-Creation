import { SetMetadata } from '@nestjs/common';

/** 标记接口无需鉴权（登录、健康检查等） */
export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
