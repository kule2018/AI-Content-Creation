import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 多模态内容扩展（阶段1）：
 *  - contents 增加 mediaType（内容形态）/ assetIds（媒体附件）；
 *  - assets 增加 width / height / durationMs（服务端解析后入库，供平台适配）。
 * 列变更用 information_schema 判断，幂等可重复执行。
 */
export class P3Media1750000000800 implements MigrationInterface {
  name = 'P3Media1750000000800';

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
    await this.addColumnIfMissing(queryRunner, 'contents', 'mediaType', "varchar(16) NOT NULL DEFAULT 'text'");
    await this.addColumnIfMissing(queryRunner, 'contents', 'assetIds', 'text NULL');
    await this.addColumnIfMissing(queryRunner, 'assets', 'width', 'int NULL');
    await this.addColumnIfMissing(queryRunner, 'assets', 'height', 'int NULL');
    await this.addColumnIfMissing(queryRunner, 'assets', 'durationMs', 'int NULL');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // 回退省略：保留媒体字段更安全
  }
}
