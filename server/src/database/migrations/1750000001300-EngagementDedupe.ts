import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 采集去重上线补丁：清理历史重复行 + 补唯一索引。
 *
 * 线上高并发采集是「先查后插」，两张表都可能产生重复行：
 *  - engagement_comments(platformCommentId, accountId)：重复评论会重复触发回复与线索归因；
 *  - engagement_published_content(contentId, accountId, platform)：重复登记会让获客看板翻倍。
 *
 * 清理策略：同键只保留最早（最小 id）的一行，其余删除，不做任何业务字段合并。
 * 幂等：索引已存在则该表跳过；可重复执行。down 只删索引，不恢复已清理数据（需从备份恢复）。
 *
 * 注意 MySQL 唯一索引允许多个 NULL：platformCommentId / accountId 为 NULL 的历史行不受索引约束，
 * 应用层已把新写入的 accountId 归一为 0，并对 platformCommentId 为空的采集保留「先查后插」兜底。
 */
export class EngagementDedupe1750000001300 implements MigrationInterface {
  name = 'EngagementDedupe1750000001300';

  private async hasIndex(queryRunner: QueryRunner, table: string, index: string): Promise<boolean> {
    const rows: any[] = await queryRunner.query(
      `SELECT INDEX_NAME FROM information_schema.STATISTICS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?`,
      [table, index],
    );
    return rows.length > 0;
  }

  private async hasTable(queryRunner: QueryRunner, table: string): Promise<boolean> {
    const rows: any[] = await queryRunner.query(
      `SELECT TABLE_NAME FROM information_schema.TABLES
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
      [table],
    );
    return rows.length > 0;
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    const commentsIndex = 'UQ_engagement_comments_platform';
    if ((await this.hasTable(queryRunner, 'engagement_comments')) && !(await this.hasIndex(queryRunner, 'engagement_comments', commentsIndex))) {
      await queryRunner.query(`
        DELETE c1 FROM \`engagement_comments\` c1
        JOIN \`engagement_comments\` c2
          ON c1.platformCommentId = c2.platformCommentId
         AND c1.accountId = c2.accountId
         AND c1.id > c2.id
        WHERE c1.platformCommentId IS NOT NULL
      `);
      await queryRunner.query(
        'CREATE UNIQUE INDEX `' + commentsIndex + '` ON `engagement_comments` (`platformCommentId`, `accountId`)',
      );
    }

    const publishedIndex = 'UQ_engagement_published_content';
    if ((await this.hasTable(queryRunner, 'engagement_published_content')) && !(await this.hasIndex(queryRunner, 'engagement_published_content', publishedIndex))) {
      await queryRunner.query(`
        DELETE p1 FROM \`engagement_published_content\` p1
        JOIN \`engagement_published_content\` p2
          ON p1.contentId = p2.contentId
         AND IFNULL(p1.accountId, 0) = IFNULL(p2.accountId, 0)
         AND p1.platform = p2.platform
         AND p1.id > p2.id
      `);
      await queryRunner.query(
        'CREATE UNIQUE INDEX `' + publishedIndex + '` ON `engagement_published_content` (`contentId`, `accountId`, `platform`)',
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await this.hasIndex(queryRunner, 'engagement_published_content', 'UQ_engagement_published_content')) {
      await queryRunner.query('DROP INDEX `UQ_engagement_published_content` ON `engagement_published_content`');
    }
    if (await this.hasIndex(queryRunner, 'engagement_comments', 'UQ_engagement_comments_platform')) {
      await queryRunner.query('DROP INDEX `UQ_engagement_comments_platform` ON `engagement_comments`');
    }
  }
}
