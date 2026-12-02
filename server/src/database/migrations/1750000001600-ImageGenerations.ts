import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 图片生成历史表：承载文生图 / 图生图的入参与产出，供「生成历史」列表与复用。
 * 幂等：表已存在则跳过。
 */
export class ImageGenerations1750000001600 implements MigrationInterface {
  name = 'ImageGenerations1750000001600';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const exists = await queryRunner.hasTable('image_generations');
    if (exists) return;
    await queryRunner.query(`
      CREATE TABLE \`image_generations\` (
        \`id\` INT NOT NULL AUTO_INCREMENT,
        \`teamId\` INT NULL,
        \`mode\` VARCHAR(16) NOT NULL DEFAULT 'text2img',
        \`model\` VARCHAR(128) NULL,
        \`prompt\` TEXT NOT NULL,
        \`negativePrompt\` TEXT NULL,
        \`size\` VARCHAR(32) NULL,
        \`style\` VARCHAR(32) NULL,
        \`seed\` INT NULL,
        \`n\` INT NOT NULL DEFAULT 1,
        \`images\` TEXT NULL,
        \`createdBy\` VARCHAR(64) NULL,
        \`createdByUser\` INT NULL,
        \`createdAt\` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        PRIMARY KEY (\`id\`),
        INDEX \`IDX_image_generations_teamId\` (\`teamId\`),
        INDEX \`IDX_image_generations_mode\` (\`mode\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS \`image_generations\``);
  }
}
