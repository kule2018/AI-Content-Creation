import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 内容生产协作任务表。
 *
 * 与 publish_tasks（机器发布队列）分开建表，避免把「人的工单」塞进队列状态机。
 * CREATE TABLE IF NOT EXISTS 幂等：全新库与已有库都可重复执行。
 */
export class OpsTasks1750000001200 implements MigrationInterface {
  name = 'OpsTasks1750000001200';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS \`ops_tasks\` (
      \`id\` int NOT NULL AUTO_INCREMENT,
      \`teamId\` int NULL,
      \`title\` varchar(200) NOT NULL,
      \`description\` text NULL,
      \`type\` varchar(24) NOT NULL DEFAULT 'custom',
      \`status\` varchar(16) NOT NULL DEFAULT 'todo',
      \`priority\` varchar(8) NOT NULL DEFAULT 'medium',
      \`assigneeId\` int NULL,
      \`assigneeName\` varchar(64) NULL,
      \`dueAt\` datetime NULL,
      \`sourceType\` varchar(16) NULL,
      \`sourceId\` int NULL,
      \`sourceTitle\` varchar(200) NULL,
      \`createdBy\` varchar(64) NULL,
      \`completedAt\` datetime NULL,
      \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
      INDEX \`IDX_ops_tasks_team\` (\`teamId\`),
      INDEX \`IDX_ops_tasks_type\` (\`type\`),
      INDEX \`IDX_ops_tasks_status\` (\`status\`),
      INDEX \`IDX_ops_tasks_assignee\` (\`assigneeId\`),
      INDEX \`IDX_ops_tasks_due\` (\`dueAt\`),
      PRIMARY KEY (\`id\`)
    ) ENGINE=InnoDB`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS `ops_tasks`');
  }
}
