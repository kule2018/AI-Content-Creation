import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuditService } from './audit.service';
import { PageQueryDto } from '../pagination';
import { Roles } from '../../auth/decorators/roles.decorator';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { Permissions } from '../../auth/decorators/permissions.decorator';

/**
 * 审计日志检索：/api/audit
 * 只提供查询能力，不提供修改与删除 —— 日志仅追加、不可篡改。
 */
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Permissions('settings')
@Controller('audit')
export class AuditController {
  constructor(private readonly service: AuditService) {}

  @Roles('admin')
  @Get()
  list(@Query() query: PageQueryDto & { userId?: number; action?: string; targetType?: string }) {
    return this.service.list(query);
  }

  /** 导出审计日志（CSV / JSON），与 list 同样检索条件但导出全部匹配行 */
  @Get('export')
  exportAudit(
    @Query('format') format: 'csv' | 'json' = 'csv',
    @Query() query: PageQueryDto & { userId?: number; action?: string; targetType?: string },
  ) {
    return this.service.exportAudit(format, query);
  }
}
