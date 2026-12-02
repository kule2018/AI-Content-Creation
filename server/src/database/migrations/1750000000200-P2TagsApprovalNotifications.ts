import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * P2-1 内容标签体系 / 多级审批 / 通知偏好 相关 schema：
 *  - contents 表：补齐 scheduledPublishAt（内容日历排期，P0-3 引入，此处一并补齐）、
 *    tags（标签体系）、approvalStep / approvalLevels / approvalChain（多级审批）；
 *  - notifications 表：新增 userId（定向通知接收者，空=团队广播）；
 *  - 新建 notification_preferences 表（用户通知偏好开关）。
 *
 * 新增列用 information_schema 判断后再 ALTER，新表用 CREATE TABLE IF NOT EXISTS，
 * 兼容「已用 synchronize 建过表」的开发库，幂等可重复执行；生产库 DB_SYNC=false 时靠此迁移补齐。
 */
export class P2TagsApprovalNotifications1750000000200 implements MigrationInterface {
  name = 'P2TagsApprovalNotifications1750000000200';

  private async hasColumn(
    queryRunner: QueryRunner,
    table: string,
    column: string,
  ): Promise<boolean> {
    const rows: { COLUMN_NAME: string }[] = await queryRunner.query(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${table}' AND COLUMN_NAME = '${column}'`,
    );
    return rows.length > 0;
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1) contents：补齐 P2-1（及内容日历）新增列
    if (!(await this.hasColumn(queryRunner, 'contents', 'scheduledPublishAt'))) {
      await queryRunner.query(
        'ALTER TABLE contents ADD COLUMN scheduledPublishAt datetime(6) NULL COMMENT \'计划发布时间（内容日历排期）\'',
      );
      await queryRunner.query(
        'ALTER TABLE contents ADD INDEX IDX_contents_scheduled (scheduledPublishAt)',
      );
    }
    if (!(await this.hasColumn(queryRunner, 'contents', 'tags'))) {
      await queryRunner.query(
        'ALTER TABLE contents ADD COLUMN tags text NULL COMMENT \'标签（JSON 数组，规范化小写存储）\'',
      );
    }
    if (!(await this.hasColumn(queryRunner, 'contents', 'approvalStep'))) {
      await queryRunner.query(
        "ALTER TABLE contents ADD COLUMN approvalStep int NOT NULL DEFAULT '1' COMMENT '审批当前层级'",
      );
    }
    if (!(await this.hasColumn(queryRunner, 'contents', 'approvalLevels'))) {
      await queryRunner.query(
        "ALTER TABLE contents ADD COLUMN approvalLevels int NOT NULL DEFAULT '1' COMMENT '审批总级数（1=单级）'",
      );
    }
    if (!(await this.hasColumn(queryRunner, 'contents', 'approvalChain'))) {
      await queryRunner.query(
        'ALTER TABLE contents ADD COLUMN approvalChain text NULL COMMENT \'审批链记录 JSON\'',
      );
    }

    // 2) notifications：新增 userId（定向接收者）
    if (!(await this.hasColumn(queryRunner, 'notifications', 'userId'))) {
      await queryRunner.query(
        'ALTER TABLE notifications ADD COLUMN userId int NULL COMMENT \'定向接收者；空=团队广播\'',
      );
      await queryRunner.query(
        'ALTER TABLE notifications ADD INDEX IDX_notifications_user (userId)',
      );
    }

    // 3) 新建 notification_preferences
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`notification_preferences\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`userId\` int NULL,
        \`category\` varchar(24) NOT NULL,
        \`enabled\` tinyint NOT NULL DEFAULT 1,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        PRIMARY KEY (\`id\`),
        INDEX \`IDX_np_user\` (\`userId\`),
        INDEX \`IDX_np_category\` (\`category\`),
        UNIQUE INDEX \`IDX_np_user_cat\` (\`userId\`, \`category\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS `notification_preferences`');
    await queryRunner.query('ALTER TABLE notifications DROP INDEX IDX_notifications_user');
    await queryRunner.query('ALTER TABLE notifications DROP COLUMN userId');
    await queryRunner.query('ALTER TABLE contents DROP COLUMN approvalChain');
    await queryRunner.query('ALTER TABLE contents DROP COLUMN approvalLevels');
    await queryRunner.query('ALTER TABLE contents DROP COLUMN approvalStep');
    await queryRunner.query('ALTER TABLE contents DROP COLUMN tags');
    await queryRunner.query('ALTER TABLE contents DROP INDEX IDX_contents_scheduled');
    await queryRunner.query('ALTER TABLE contents DROP COLUMN scheduledPublishAt');
  }
}
