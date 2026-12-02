import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Asset } from '../assets/entities/asset.entity';
import { Content } from '../content/entities/content.entity';
import { TrendingTopic } from '../topics/entities/trending-topic.entity';
import { AuthModule } from '../auth/auth.module';
import { SearchService } from './search.service';
import { SearchController } from './search.controller';

/** 全局搜索 / 统一标签聚合模块。 */
@Module({
  imports: [TypeOrmModule.forFeature([Asset, Content, TrendingTopic]), AuthModule],
  controllers: [SearchController],
  providers: [SearchService],
})
export class SearchModule {}
