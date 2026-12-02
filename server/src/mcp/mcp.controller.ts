import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { McpService } from './mcp.service';
import { CallToolDto, CreateMcpServerDto, UpdateMcpServerDto } from './dto/mcp.dto';
import { Permissions } from '../auth/decorators/permissions.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RolesGuard } from '../auth/guards/roles.guard';

import { Roles } from '../auth/decorators/roles.decorator';

/**
 * MCP 接口：/api/mcp/*
 *  - GET    /api/mcp/servers              服务列表
 *  - POST   /api/mcp/servers/:id/connect  连接并同步工具
 *  - POST   /api/mcp/servers/:id/disconnect
 *  - GET    /api/mcp/servers/:id/tools    工具清单
 *  - POST   /api/mcp/tools/call           调用工具
 *
 * 安全约束：注册 MCP 等于在服务器上拉起子进程（stdio 传输会 spawn 命令），
 * 因此「写操作」只开放管理员；运营 / 审核角色可以浏览与调用已登记的工具，不能新增命令。
 */
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Permissions('ai')
@Controller('mcp')
export class McpController {
  constructor(private readonly service: McpService) {}

  @Get('servers')
  listServers() {
    return this.service.listServers();
  }

  @Roles('admin')
  @Post('servers')
  createServer(@Body() dto: CreateMcpServerDto) {
    return this.service.createServer(dto);
  }

  @Roles('admin')
  @Patch('servers/:id')
  updateServer(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateMcpServerDto) {
    return this.service.updateServer(id, dto);
  }

  @Roles('admin')
  @Delete('servers/:id')
  removeServer(@Param('id', ParseIntPipe) id: number) {
    return this.service.removeServer(id);
  }

  @Roles('admin')
  @Post('servers/:id/connect')
  connect(@Param('id', ParseIntPipe) id: number) {
    return this.service.connect(id);
  }

  @Roles('admin')
  @Post('servers/:id/disconnect')
  disconnect(@Param('id', ParseIntPipe) id: number) {
    return this.service.disconnect(id);
  }

  @Get('servers/:id/tools')
  listTools(@Param('id', ParseIntPipe) id: number) {
    return this.service.listTools(id);
  }

  @Post('tools/call')
  callTool(@Body() dto: CallToolDto) {
    return this.service.callTool(dto);
  }
}
