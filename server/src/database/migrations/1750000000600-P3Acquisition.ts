import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 获客扩展：Lead 渠道/实验归因字段、ExperimentMetric 获客指标、LeadForm 表单、EngagementPublishedContent 发布归因。
 * 列变更用 information_schema 判断，幂等可重复执行。
 */
export class P3Acquisition1750000000600 implements MigrationInterface {
  name = 'P3Acquisition1750000000600';

  private async hasColumn(qr: QueryRunner, table: string, column: string): Promise<boolean> {
    const rows = await qr.query(
      `SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = '${table}' AND column_name = '${column}'`,
    );
    return rows.length > 0;
  }

  private async addColumnIfMissing(
    qr: QueryRunner,
    table: string,
    column: string,
    definition: string,
  ): Promise<void> {
    if (!(await this.hasColumn(qr, table, column))) {
      await qr.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
    }
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await this.addColumnIfMissing(queryRunner, 'leads', 'utmSource', 'varchar(64) NULL');
    await this.addColumnIfMissing(queryRunner, 'leads', 'utmMedium', 'varchar(64) NULL');
    await this.addColumnIfMissing(queryRunner, 'leads', 'utmCampaign', 'varchar(64) NULL');
    await this.addColumnIfMissing(queryRunner, 'leads', 'experimentId', 'int NULL');
    await this.addColumnIfMissing(queryRunner, 'leads', 'variantKey', 'varchar(64) NULL');
    await this.addColumnIfMissing(queryRunner, 'experiment_metrics', 'leadCount', 'int NOT NULL DEFAULT 0');

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`lead_forms\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`formKey\` varchar(64) NOT NULL,
        \`teamId\` int NULL,
        \`title\` varchar(128) NOT NULL,
        \`description\` text NULL,
        \`fields\` text NULL,
        \`utmSource\` varchar(64) NULL,
        \`utmMedium\` varchar(64) NULL,
        \`utmCampaign\` varchar(64) NULL,
        \`status\` varchar(16) NOT NULL DEFAULT 'active',
        \`landingUrl\` varchar(512) NULL,
        \`createdBy\` varchar(64) NULL,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        UNIQUE INDEX \`IDX_lf_key\` (\`formKey\`),
        INDEX \`IDX_lf_team\` (\`teamId\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`engagement_published_content\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`teamId\` int NULL,
        \`contentId\` int NOT NULL,
        \`accountId\` int NULL,
        \`platform\` varchar(32) NOT NULL,
        \`publishedTaskId\` int NULL,
        \`publishedAt\` datetime NULL,
        \`status\` varchar(16) NOT NULL DEFAULT 'active',
        \`leadCount\` int NOT NULL DEFAULT 0,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        INDEX \`IDX_epc_content\` (\`contentId\`),
        INDEX \`IDX_epc_team\` (\`teamId\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS `engagement_published_content`');
    await queryRunner.query('DROP TABLE IF EXISTS `lead_forms`');
  }
}
