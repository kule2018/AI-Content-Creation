import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * AI 成本核算与品牌知识库：新增 ai_usage_logs、knowledge_entries，
 * 并给 ai_models 补两个单价列（元 / 千 token）。
 *
 * 单价列用 information_schema 判断后再 ALTER，兼容已经用 synchronize 建过表的库。
 */
export class AiUsageAndKnowledge1750000000100 implements MigrationInterface {
  name = 'AiUsageAndKnowledge1750000000100';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`ai_usage_logs\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`teamId\` int NULL,
        \`providerId\` int NULL,
        \`modelKey\` varchar(128) NOT NULL,
        \`scene\` varchar(32) NOT NULL DEFAULT 'invoke',
        \`promptTokens\` int NOT NULL DEFAULT 0,
        \`completionTokens\` int NOT NULL DEFAULT 0,
        \`totalTokens\` int NOT NULL DEFAULT 0,
        \`latencyMs\` int NOT NULL DEFAULT 0,
        \`cost\` decimal(12,6) NOT NULL DEFAULT 0,
        \`success\` tinyint NOT NULL DEFAULT 1,
        \`createdBy\` varchar(64) NULL,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        PRIMARY KEY (\`id\`),
        INDEX \`IDX_ai_usage_team\` (\`teamId\`),
        INDEX \`IDX_ai_usage_model\` (\`modelKey\`),
        INDEX \`IDX_ai_usage_scene\` (\`scene\`),
        INDEX \`IDX_ai_usage_created\` (\`createdAt\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`knowledge_entries\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`teamId\` int NULL,
        \`type\` varchar(24) NOT NULL DEFAULT 'other',
        \`title\` varchar(128) NOT NULL,
        \`content\` text NOT NULL,
        \`tags\` varchar(255) NULL,
        \`priority\` int NOT NULL DEFAULT 0,
        \`enabled\` tinyint NOT NULL DEFAULT 1,
        \`createdBy\` varchar(64) NULL,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        PRIMARY KEY (\`id\`),
        INDEX \`IDX_knowledge_team\` (\`teamId\`),
        INDEX \`IDX_knowledge_type\` (\`type\`),
        INDEX \`IDX_knowledge_enabled\` (\`enabled\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    const columns: { COLUMN_NAME: string }[] = await queryRunner.query(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ai_models'
         AND COLUMN_NAME IN ('inputPrice', 'outputPrice')`,
    );
    const existing = new Set(columns.map((c) => c.COLUMN_NAME));
    if (!existing.has('inputPrice')) {
      await queryRunner.query(
        "ALTER TABLE `ai_models` ADD COLUMN `inputPrice` decimal(10,4) NOT NULL DEFAULT 0 COMMENT '输入单价（元/千token）'",
      );
    }
    if (!existing.has('outputPrice')) {
      await queryRunner.query(
        "ALTER TABLE `ai_models` ADD COLUMN `outputPrice` decimal(10,4) NOT NULL DEFAULT 0 COMMENT '输出单价（元/千token）'",
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS `knowledge_entries`');
    await queryRunner.query('DROP TABLE IF EXISTS `ai_usage_logs`');
    await queryRunner.query('ALTER TABLE `ai_models` DROP COLUMN `inputPrice`');
    await queryRunner.query('ALTER TABLE `ai_models` DROP COLUMN `outputPrice`');
  }
}
