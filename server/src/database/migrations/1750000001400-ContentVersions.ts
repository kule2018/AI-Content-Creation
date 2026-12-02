import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 内容版本历史表：记录创作台每次创建 / AI 生成 / 改稿 / 审核通过 / 回退的快照。
 * 幂等：表已存在则跳过。
 */
export class ContentVersions1750000001400 implements MigrationInterface {
  name = 'ContentVersions1750000001400';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`content_versions\` (
        \`id\` INT NOT NULL AUTO_INCREMENT,
        \`contentId\` INT NOT NULL,
        \`teamId\` INT NULL,
        \`title\` VARCHAR(200) NOT NULL,
        \`body\` TEXT NOT NULL,
        \`tags\` TEXT NULL,
        \`assetIds\` TEXT NULL,
        \`mediaType\` VARCHAR(16) NOT NULL DEFAULT 'text',
        \`platformVariants\` TEXT NULL,
        \`snapshotType\` VARCHAR(16) NOT NULL DEFAULT 'edit',
        \`note\` VARCHAR(255) NULL,
        \`createdBy\` VARCHAR(64) NULL,
        \`createdByUser\` INT NULL,
        \`createdAt\` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        PRIMARY KEY (\`id\`),
        INDEX \`IDX_content_versions_content\` (\`contentId\`),
        INDEX \`IDX_content_versions_team\` (\`teamId\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS `content_versions`');
  }
}
