import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiModule } from '../ai/ai.module';
import { AuthModule } from '../auth/auth.module';
import { PromptService } from './prompt.service';
import { PromptController } from './prompt.controller';
import { PromptTemplate } from './entities/prompt-template.entity';
import { PromptTemplateVersion } from './entities/prompt-version.entity';

/** Prompt 模板模块：依赖 AI 模块提供试跑能力。 */
@Module({
  imports: [TypeOrmModule.forFeature([PromptTemplate, PromptTemplateVersion]), AiModule, AuthModule],
  controllers: [PromptController],
  providers: [PromptService],
  exports: [PromptService],
})
export class PromptModule {}
