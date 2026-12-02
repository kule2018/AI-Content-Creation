import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 媒体合规（P3）：新增 media_reviews 审核记录表。
 *
 * 图片 / 视频 / 音频的审核结论落库，供审核队列、发布卡口与合规看板复用。
 * 使用 CREATE TABLE IF NOT EXISTS，幂等可重复执行。
 */
export class MediaModeration1750000000900 implements MigrationInterface {
  name = 'MediaModeration1750000000900';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`media_reviews\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`teamId\` int NULL,
        \`assetId\` int NOT NULL,
        \`assetType\` varchar(16) NOT NULL DEFAULT 'image',
        \`status\` varchar(16) NOT NULL DEFAULT 'pending',
        \`action\` varchar(16) NOT NULL DEFAULT 'pass',
        \`score\` int NOT NULL DEFAULT 0,
        \`labels\` text NULL,
        \`transcript\` text NULL,
        \`frames\` int NOT NULL DEFAULT 0,
        \`engine\` varchar(128) NULL,
        \`reasons\` text NULL,
        \`detail\` text NULL,
        \`createdBy\` varchar(64) NULL,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        PRIMARY KEY (\`id\`),
        KEY \`IDX_media_reviews_asset\` (\`assetId\`),
        KEY \`IDX_media_reviews_team\` (\`teamId\`),
        KEY \`IDX_media_reviews_status\` (\`status\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS `media_reviews`');
  }
}
