import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * P3 选题热点 / A/B 实验 相关表：
 *  - trending_topics（选题热点库）
 *  - experiments / experiment_variants / experiment_metrics（A/B 实验）
 *
 * 全部用 CREATE TABLE IF NOT EXISTS，兼容「已用 synchronize 建过表」的开发库，幂等可重复执行。
 */
export class P3TopicsAndExperiments1750000000300 implements MigrationInterface {
  name = 'P3TopicsAndExperiments1750000000300';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`trending_topics\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`teamId\` int NULL,
        \`title\` varchar(200) NOT NULL,
        \`platform\` varchar(32) NOT NULL DEFAULT '*',
        \`source\` varchar(32) NOT NULL DEFAULT 'manual',
        \`heat\` int NOT NULL DEFAULT 0,
        \`url\` varchar(512) NULL,
        \`status\` varchar(16) NOT NULL DEFAULT 'active',
        \`note\` text NULL,
        \`expiredAt\` datetime NULL,
        \`createdBy\` varchar(64) NULL,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        INDEX \`IDX_tt_team\` (\`teamId\`),
        INDEX \`IDX_tt_platform\` (\`platform\`),
        INDEX \`IDX_tt_status\` (\`status\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`experiments\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`teamId\` int NULL,
        \`key\` varchar(64) NOT NULL,
        \`name\` varchar(128) NOT NULL,
        \`status\` varchar(16) NOT NULL DEFAULT 'draft',
        \`startedAt\` datetime NULL,
        \`endedAt\` datetime NULL,
        \`createdBy\` varchar(64) NULL,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        INDEX \`IDX_exp_team\` (\`teamId\`),
        INDEX \`IDX_exp_status\` (\`status\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`experiment_variants\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`experimentId\` int NOT NULL,
        \`key\` varchar(64) NOT NULL,
        \`name\` varchar(128) NOT NULL,
        \`trafficRatio\` int NOT NULL DEFAULT 0,
        \`payload\` text NULL,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        INDEX \`IDX_ev_exp\` (\`experimentId\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`experiment_metrics\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`experimentId\` int NOT NULL,
        \`variantKey\` varchar(64) NOT NULL,
        \`date\` varchar(10) NOT NULL,
        \`exposures\` int NOT NULL DEFAULT 0,
        \`conversions\` int NOT NULL DEFAULT 0,
        INDEX \`IDX_em_exp\` (\`experimentId\`),
        INDEX \`IDX_em_variant\` (\`variantKey\`),
        INDEX \`IDX_em_date\` (\`date\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS `experiment_metrics`');
    await queryRunner.query('DROP TABLE IF EXISTS `experiment_variants`');
    await queryRunner.query('DROP TABLE IF EXISTS `experiments`');
    await queryRunner.query('DROP TABLE IF EXISTS `trending_topics`');
  }
}
