import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * P3 开放 API：api_keys（密钥）与 webhooks（出站事件）两张表。
 * 用 CREATE TABLE IF NOT EXISTS，幂等可重复执行。
 */
export class P3OpenApi1750000000500 implements MigrationInterface {
  name = 'P3OpenApi1750000000500';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`api_keys\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`teamId\` int NULL,
        \`name\` varchar(64) NOT NULL,
        \`prefix\` varchar(64) NOT NULL,
        \`keyHash\` text NOT NULL,
        \`scopes\` text NULL,
        \`status\` varchar(16) NOT NULL DEFAULT 'active',
        \`createdBy\` varchar(64) NULL,
        \`lastUsedAt\` datetime NULL,
        \`expiresAt\` datetime NULL,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        INDEX \`IDX_ak_team\` (\`teamId\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`webhooks\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`teamId\` int NULL,
        \`url\` varchar(512) NOT NULL,
        \`events\` text NOT NULL,
        \`secret\` varchar(64) NOT NULL,
        \`status\` varchar(16) NOT NULL DEFAULT 'active',
        \`lastStatus\` varchar(16) NULL,
        \`lastError\` text NULL,
        \`lastFiredAt\` datetime NULL,
        \`createdBy\` varchar(64) NULL,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        INDEX \`IDX_wh_team\` (\`teamId\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS `webhooks`');
    await queryRunner.query('DROP TABLE IF EXISTS `api_keys`');
  }
}
