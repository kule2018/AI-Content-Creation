import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 线索联系方式落库：公开留资表单此前提交的手机 / 邮箱被丢弃，
 * 导致线索无法跟进、客户档案没有联系方式。补 leads 两个字段。
 * 幂等：字段已存在则跳过。
 */
export class LeadContactPii1750000002000 implements MigrationInterface {
  name = 'LeadContactPii1750000002000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const hasPhone = await queryRunner.hasColumn('leads', 'contactPhone');
    if (!hasPhone) {
      await queryRunner.query(`ALTER TABLE \`leads\` ADD \`contactPhone\` VARCHAR(32) NULL`);
    }
    const hasEmail = await queryRunner.hasColumn('leads', 'contactEmail');
    if (!hasEmail) {
      await queryRunner.query(`ALTER TABLE \`leads\` ADD \`contactEmail\` VARCHAR(128) NULL`);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const col of ['contactPhone', 'contactEmail']) {
      const has = await queryRunner.hasColumn('leads', col);
      if (has) await queryRunner.query(`ALTER TABLE \`leads\` DROP COLUMN \`${col}\``);
    }
  }
}
