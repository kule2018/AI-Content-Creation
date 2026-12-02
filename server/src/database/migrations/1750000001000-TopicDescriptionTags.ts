import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 选题库字段补齐：trending_topics 新增 description / tags。
 *
 * 前端选题模型使用 description（说明）与 tags（标签数组），
 * 与内容 / 素材统一标签体系；历史表只有 note / heat，这里做幂等补列。
 * MySQL 不支持 ADD COLUMN IF NOT EXISTS，先查 information_schema 再决定是否执行。
 */
export class TopicDescriptionTags1750000001000 implements MigrationInterface {
  name = 'TopicDescriptionTags1750000001000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const rows: any[] = await queryRunner.query(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'trending_topics'
         AND COLUMN_NAME IN ('description', 'tags')`,
    );
    const have = new Set(rows.map((r) => String(r.COLUMN_NAME).toLowerCase()));

    if (!have.has('description')) {
      await queryRunner.query('ALTER TABLE `trending_topics` ADD COLUMN `description` text NULL AFTER `title`');
    }
    if (!have.has('tags')) {
      await queryRunner.query('ALTER TABLE `trending_topics` ADD COLUMN `tags` text NULL AFTER `description`');
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const rows: any[] = await queryRunner.query(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'trending_topics'
         AND COLUMN_NAME IN ('description', 'tags')`,
    );
    const have = new Set(rows.map((r) => String(r.COLUMN_NAME).toLowerCase()));
    if (have.has('tags')) await queryRunner.query('ALTER TABLE `trending_topics` DROP COLUMN `tags`');
    if (have.has('description')) await queryRunner.query('ALTER TABLE `trending_topics` DROP COLUMN `description`');
  }
}
