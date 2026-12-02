import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 多平台版本效果归因：publish_tasks 记录该任务实际使用的平台版本。
 *
 * NULL = 原稿分发；非 NULL = 使用的 variant code（与账号 platform 一致）。
 * 只有落了这个标记，才能在数据复盘里对比「用版本」与「用原稿」的真实表现。
 * MySQL 不支持 ADD COLUMN IF NOT EXISTS，先查 information_schema 再决定是否执行。
 */
export class VariantAttribution1750000001100 implements MigrationInterface {
  name = 'VariantAttribution1750000001100';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const rows: any[] = await queryRunner.query(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'publish_tasks'
         AND COLUMN_NAME = 'variantPlatform'`,
    );
    if (!rows.length) {
      await queryRunner.query(
        'ALTER TABLE `publish_tasks` ADD COLUMN `variantPlatform` varchar(32) NULL AFTER `platform`',
      );
    }

    const indexes: any[] = await queryRunner.query(
      `SELECT INDEX_NAME FROM information_schema.STATISTICS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'publish_tasks'
         AND INDEX_NAME = 'IDX_publish_tasks_variant_platform'`,
    );
    if (!indexes.length) {
      await queryRunner.query(
        'CREATE INDEX `IDX_publish_tasks_variant_platform` ON `publish_tasks` (`variantPlatform`)',
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const indexes: any[] = await queryRunner.query(
      `SELECT INDEX_NAME FROM information_schema.STATISTICS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'publish_tasks'
         AND INDEX_NAME = 'IDX_publish_tasks_variant_platform'`,
    );
    if (indexes.length) {
      await queryRunner.query('DROP INDEX `IDX_publish_tasks_variant_platform` ON `publish_tasks`');
    }
    const rows: any[] = await queryRunner.query(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'publish_tasks'
         AND COLUMN_NAME = 'variantPlatform'`,
    );
    if (rows.length) {
      await queryRunner.query('ALTER TABLE `publish_tasks` DROP COLUMN `variantPlatform`');
    }
  }
}
