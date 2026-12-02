import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { McpService } from './mcp.service';
import { McpController } from './mcp.controller';
import { McpServer } from './entities/mcp-server.entity';
import { McpTool } from './entities/mcp-tool.entity';
import { CommonModule } from '../common/common.module';
import { AuthModule } from '../auth/auth.module';

/** MCP 模块：服务注册、连接管理、工具清单与调用。 */
@Module({
  imports: [TypeOrmModule.forFeature([McpServer, McpTool]), CommonModule, AuthModule],
  controllers: [McpController],
  providers: [McpService],
  exports: [McpService],
})
export class McpModule {}
