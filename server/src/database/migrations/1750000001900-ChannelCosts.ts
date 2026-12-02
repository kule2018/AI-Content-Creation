import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 获客渠道成本表：按渠道记录投放成本，支撑 CPL / 转化成本看板。
 * 幂等：表已存在则跳过。
 */
export class ChannelCosts1750000001900 implements MigrationInterface {
  name = 'ChannelCosts1750000001900';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const exists = await queryRunner.hasTable('channel_costs');
    if (exists) return;
    await queryRunner.query(`
      CREATE TABLE \`channel_costs\` (
        \`id\` INT NOT NULL AUTO_INCREMENT,
        \`teamId\` INT NULL,
        \`channel\` VARCHAR(64) NOT NULL,
        \`campaign\` VARCHAR(64) NULL,
        \`periodStart\` DATE NULL,
        \`periodEnd\` DATE NULL,
        \`amount\` DECIMAL(12,2) NOT NULL DEFAULT 0,
        \`note\` VARCHAR(255) NULL,
        \`createdBy\` VARCHAR(64) NULL,
        \`createdAt\` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        PRIMARY KEY (\`id\`),
        INDEX \`IDX_channel_costs_teamId\` (\`teamId\`),
        INDEX \`IDX_channel_costs_channel\` (\`channel\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS \`channel_costs\``);
  }
}
