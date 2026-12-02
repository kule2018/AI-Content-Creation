import { SetMetadata } from '@nestjs/common';

/** 角色元数据键 */
export const ROLES_KEY = 'roles';

/**
 * 限定接口允许访问的角色。
 * @param roles 角色编码，如 @Roles('admin')
 */
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);
