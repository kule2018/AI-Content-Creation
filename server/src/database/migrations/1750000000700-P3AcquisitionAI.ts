import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 获客 AI 智能化：Lead 意向评分/标签/画像字段、EngagementPublishedContent 获客潜力字段。
 * 列变更用 information_schema 判断，幂等可重复执行。
 */
export class P3AcquisitionAI1750000000700 implements MigrationInterface {
  name = 'P3AcquisitionAI1750000000700';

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
    await this.addColumnIfMissing(queryRunner, 'leads', 'aiScore', 'int NULL');
    await this.addColumnIfMissing(queryRunner, 'leads', 'aiTags', 'text NULL');
    await this.addColumnIfMissing(queryRunner, 'leads', 'aiSummary', 'text NULL');
    await this.addColumnIfMissing(queryRunner, 'leads', 'aiScoredAt', 'datetime NULL');
    await this.addColumnIfMissing(queryRunner, 'engagement_published_content', 'aiPotential', 'int NULL');
    await this.addColumnIfMissing(queryRunner, 'engagement_published_content', 'aiReason', 'text NULL');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // 列回退省略：保留智能化数据更安全
  }
}
