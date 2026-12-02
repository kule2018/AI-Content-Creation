import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 平台集成相关增量表：OAuth 授权态 + 已发布内容数据快照。
 *
 * 使用 CREATE TABLE IF NOT EXISTS，可安全地在「先用 synchronize 建过表」的库上执行，
 * 也可作为全新库的首个迁移。存量业务表仍建议用 `DB_SYNC=true` 初始化一次后，
 * 再执行 `npm run migration:generate` 生成基线迁移并纳入版本管理（见 README）。
 */
export class PlatformDataIntegration1750000000000 implements MigrationInterface {
  name = 'PlatformDataIntegration1750000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`oauth_states\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`state\` varchar(64) NOT NULL,
        \`accountId\` int NOT NULL,
        \`platform\` varchar(32) NOT NULL,
        \`codeVerifier\` varchar(128) NULL,
        \`redirectUri\` varchar(255) NULL,
        \`expiresAt\` datetime NOT NULL,
        \`used\` tinyint NOT NULL DEFAULT 0,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`IDX_oauth_states_state\` (\`state\`),
        INDEX \`IDX_oauth_states_account\` (\`accountId\`),
        INDEX \`IDX_oauth_states_used\` (\`used\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`publish_metrics\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`taskId\` int NOT NULL,
        \`teamId\` int NULL,
        \`contentId\` int NULL,
        \`accountId\` int NOT NULL,
        \`platform\` varchar(32) NOT NULL,
        \`platformPostId\` varchar(128) NULL,
        \`views\` int NOT NULL DEFAULT 0,
        \`likes\` int NOT NULL DEFAULT 0,
        \`comments\` int NOT NULL DEFAULT 0,
        \`shares\` int NOT NULL DEFAULT 0,
        \`collects\` int NOT NULL DEFAULT 0,
        \`followers\` int NOT NULL DEFAULT 0,
        \`raw\` text NULL,
        \`fetchedAt\` datetime NULL,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`IDX_publish_metrics_task\` (\`taskId\`),
        INDEX \`IDX_publish_metrics_team\` (\`teamId\`),
        INDEX \`IDX_publish_metrics_content\` (\`contentId\`),
        INDEX \`IDX_publish_metrics_account\` (\`accountId\`),
        INDEX \`IDX_publish_metrics_platform\` (\`platform\`),
        INDEX \`IDX_publish_metrics_post\` (\`platformPostId\`),
        INDEX \`IDX_publish_metrics_fetched\` (\`fetchedAt\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS `publish_metrics`');
    await queryRunner.query('DROP TABLE IF EXISTS `oauth_states`');
  }
}
