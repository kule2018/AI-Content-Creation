import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 素材存储分层：新增 tier（hot / cold / archived）、lastAccessedAt、coldAt 三列，
 * 供冷存储与版本清理策略判定与流转。幂等：列已存在则跳过。
 */
export class AssetStorageTier1750000001500 implements MigrationInterface {
  name = 'AssetStorageTier1750000001500';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const has = async (col: string) => {
      const rows = (await queryRunner.query(`SHOW COLUMNS FROM \`assets\` LIKE '${col}'`)) as any[];
      return rows.length > 0;
    };
    if (!(await has('tier'))) {
      await queryRunner.query(`ALTER TABLE \`assets\` ADD COLUMN \`tier\` VARCHAR(16) NOT NULL DEFAULT 'hot'`);
      await queryRunner.query(`ALTER TABLE \`assets\` ADD INDEX \`IDX_assets_tier\` (\`tier\`)`);
    }
    if (!(await has('lastAccessedAt'))) {
      await queryRunner.query(`ALTER TABLE \`assets\` ADD COLUMN \`lastAccessedAt\` DATETIME(6) NULL`);
    }
    if (!(await has('coldAt'))) {
      await queryRunner.query(`ALTER TABLE \`assets\` ADD COLUMN \`coldAt\` DATETIME(6) NULL`);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE \`assets\` DROP INDEX \`IDX_assets_tier\``).catch(() => undefined);
    await queryRunner.query(`ALTER TABLE \`assets\` DROP COLUMN \`tier\``).catch(() => undefined);
    await queryRunner.query(`ALTER TABLE \`assets\` DROP COLUMN \`lastAccessedAt\``).catch(() => undefined);
    await queryRunner.query(`ALTER TABLE \`assets\` DROP COLUMN \`coldAt\``).catch(() => undefined);
  }
}
