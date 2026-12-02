import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 话术 A/B 效果回流：记录每次回复使用的规则与变体下标，
 * 用于统计各变体的发送量 / 转化量，指导话术优选。
 * 幂等：字段已存在则跳过。
 */
export class ReplyVariantTracking1750000002100 implements MigrationInterface {
  name = 'ReplyVariantTracking1750000002100';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const hasRule = await queryRunner.hasColumn('engagement_comments', 'replyRuleId');
    if (!hasRule) {
      await queryRunner.query(`ALTER TABLE \`engagement_comments\` ADD \`replyRuleId\` INT NULL`);
      await queryRunner.query(
        `ALTER TABLE \`engagement_comments\` ADD INDEX \`IDX_engagement_comments_replyRuleId\` (\`replyRuleId\`)`,
      );
    }
    const hasVariant = await queryRunner.hasColumn('engagement_comments', 'replyVariantIndex');
    if (!hasVariant) {
      await queryRunner.query(`ALTER TABLE \`engagement_comments\` ADD \`replyVariantIndex\` INT NULL`);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const col of ['replyRuleId', 'replyVariantIndex']) {
      const has = await queryRunner.hasColumn('engagement_comments', col);
      if (has) await queryRunner.query(`ALTER TABLE \`engagement_comments\` DROP COLUMN \`${col}\``);
    }
  }
}
