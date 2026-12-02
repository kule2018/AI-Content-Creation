import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { TaskCenterService } from './task-center.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { RequestUser } from '../auth/jwt.strategy';

/**
 * 任务中心：/api/tasks/center
 * 顶栏抽屉唯一数据来源（发布中 / 待审核 / 失败待处理），按登录用户团队收敛。
 */
@UseGuards(JwtAuthGuard)
@Controller('tasks')
export class TaskCenterController {
  constructor(private readonly service: TaskCenterService) {}

  @Get('center')
  center(@Query('limit') limit?: string, @CurrentUser() user?: RequestUser) {
    return this.service.summary(user, limit ? Number(limit) : 5);
  }
}
