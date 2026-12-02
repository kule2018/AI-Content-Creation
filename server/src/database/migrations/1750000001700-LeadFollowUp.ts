import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 线索跟进闭环：
 *  - leads 增加 poolStatus / lastContactAt / nextFollowUpAt；
 *  - 新建 lead_activities 跟进时间线表；
 *  - 按现有 assignedTo 回填公海状态。
 * 幂等：字段/表已存在则跳过。
 */
export class LeadFollowUp1750000001700 implements MigrationInterface {
  name = 'LeadFollowUp1750000001700';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const hasPool = await queryRunner.hasColumn('leads', 'poolStatus');
    if (!hasPool) {
      await queryRunner.query(`ALTER TABLE \`leads\` ADD \`poolStatus\` VARCHAR(16) NOT NULL DEFAULT 'pool'`);
      await queryRunner.query(`ALTER TABLE \`leads\` ADD INDEX \`IDX_leads_poolStatus\` (\`poolStatus\`)`);
    }
    const hasLast = await queryRunner.hasColumn('leads', 'lastContactAt');
    if (!hasLast) {
      await queryRunner.query(`ALTER TABLE \`leads\` ADD \`lastContactAt\` DATETIME(6) NULL`);
    }
    const hasNext = await queryRunner.hasColumn('leads', 'nextFollowUpAt');
    if (!hasNext) {
      await queryRunner.query(`ALTER TABLE \`leads\` ADD \`nextFollowUpAt\` DATETIME(6) NULL`);
      await queryRunner.query(`ALTER TABLE \`leads\` ADD INDEX \`IDX_leads_nextFollowUpAt\` (\`nextFollowUpAt\`)`);
    }

    const exists = await queryRunner.hasTable('lead_activities');
    if (!exists) {
      await queryRunner.query(`
        CREATE TABLE \`lead_activities\` (
          \`id\` INT NOT NULL AUTO_INCREMENT,
          \`teamId\` INT NULL,
          \`leadId\` INT NOT NULL,
          \`type\` VARCHAR(16) NOT NULL DEFAULT 'note',
          \`content\` TEXT NOT NULL,
          \`fromStatus\` VARCHAR(16) NULL,
          \`toStatus\` VARCHAR(16) NULL,
          \`operatorId\` INT NULL,
          \`operatorName\` VARCHAR(64) NULL,
          \`nextFollowUpAt\` DATETIME(6) NULL,
          \`createdAt\` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
          PRIMARY KEY (\`id\`),
          INDEX \`IDX_lead_activities_teamId\` (\`teamId\`),
          INDEX \`IDX_lead_activities_leadId\` (\`leadId\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);
    }

    // 已有负责人视为已认领；未分配的进入公海
    await queryRunner.query(`UPDATE \`leads\` SET \`poolStatus\` = 'owned' WHERE \`assignedTo\` IS NOT NULL`);
    await queryRunner.query(`UPDATE \`leads\` SET \`poolStatus\` = 'pool' WHERE \`assignedTo\` IS NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS \`lead_activities\``);
    const cols = ['poolStatus', 'lastContactAt', 'nextFollowUpAt'];
    for (const col of cols) {
      const has = await queryRunner.hasColumn('leads', col);
      if (has) await queryRunner.query(`ALTER TABLE \`leads\` DROP COLUMN \`${col}\``);
    }
  }
}
