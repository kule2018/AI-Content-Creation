import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * P3 知识库向量化：给 knowledge_entries 增加 embedding 列（JSON 浮点数组，存文本向量）。
 *
 * 用 information_schema 判断列是否存在，已用 synchronize 建过表的开发库会安全跳过。
 */
export class P3KnowledgeEmbedding1750000000400 implements MigrationInterface {
  name = 'P3KnowledgeEmbedding1750000000400';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const has = await queryRunner.query(
      `SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'knowledge_entries' AND column_name = 'embedding'`,
    );
    if (!has.length) {
      await queryRunner.query('ALTER TABLE `knowledge_entries` ADD COLUMN `embedding` text NULL');
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE `knowledge_entries` DROP COLUMN `embedding`');
  }
}
