import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { KnowledgeController } from './knowledge.controller';
import { KnowledgeService } from './knowledge.service';
import { KnowledgeEntry } from './entities/knowledge-entry.entity';
import { AuthModule } from '../auth/auth.module';
import { AiModule } from '../ai/ai.module';

/**
 * 品牌知识库模块。
 * 导出 KnowledgeService：内容生成时注入事实参考，避免模型编造参数与承诺。
 */
@Module({
  imports: [TypeOrmModule.forFeature([KnowledgeEntry]), AuthModule, AiModule],
  controllers: [KnowledgeController],
  providers: [KnowledgeService],
  exports: [KnowledgeService],
})
export class KnowledgeModule {}
