import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 客户主数据：
 *  - 新建 contacts 客户档案表；
 *  - leads 增加 contactId；
 *  - 按「团队 + 姓名」从既有线索回填客户档案，并把线索挂到对应客户。
 * 幂等：表 / 字段已存在则跳过；客户表已有数据时不重复回填。
 */
export class Contacts1750000001800 implements MigrationInterface {
  name = 'Contacts1750000001800';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const hasContacts = await queryRunner.hasTable('contacts');
    if (!hasContacts) {
      await queryRunner.query(`
        CREATE TABLE \`contacts\` (
          \`id\` INT NOT NULL AUTO_INCREMENT,
          \`teamId\` INT NULL,
          \`name\` VARCHAR(128) NOT NULL,
          \`phone\` VARCHAR(32) NULL,
          \`email\` VARCHAR(128) NULL,
          \`platforms\` TEXT NULL,
          \`leadCount\` INT NOT NULL DEFAULT 0,
          \`qualifiedCount\` INT NOT NULL DEFAULT 0,
          \`aiScore\` INT NULL,
          \`lastContactAt\` DATETIME(6) NULL,
          \`remark\` VARCHAR(255) NULL,
          \`createdBy\` VARCHAR(64) NULL,
          \`createdAt\` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
          \`updatedAt\` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
          PRIMARY KEY (\`id\`),
          INDEX \`IDX_contacts_teamId\` (\`teamId\`),
          INDEX \`IDX_contacts_name\` (\`name\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);
    }

    const hasContactId = await queryRunner.hasColumn('leads', 'contactId');
    if (!hasContactId) {
      await queryRunner.query(`ALTER TABLE \`leads\` ADD \`contactId\` INT NULL`);
      await queryRunner.query(`ALTER TABLE \`leads\` ADD INDEX \`IDX_leads_contactId\` (\`contactId\`)`);
    }

    // 客户表为空时，从既有线索按「团队 + 姓名」回填一次
    const countRows: any[] = await queryRunner.query(`SELECT COUNT(*) AS c FROM \`contacts\``);
    const existing = Number(countRows?.[0]?.c ?? 0);
    if (existing === 0) {
      await queryRunner.query(`
        INSERT INTO \`contacts\` (\`teamId\`, \`name\`, \`leadCount\`, \`qualifiedCount\`, \`aiScore\`, \`lastContactAt\`)
        SELECT l.\`teamId\`, l.\`contactName\`,
               COUNT(*),
               SUM(CASE WHEN l.\`contactStatus\` = 'qualified' THEN 1 ELSE 0 END),
               MAX(l.\`aiScore\`),
               MAX(l.\`lastContactAt\`)
        FROM \`leads\` l
        WHERE l.\`contactName\` IS NOT NULL AND l.\`contactName\` <> ''
        GROUP BY l.\`teamId\`, l.\`contactName\`
      `);
    }

    // 把尚未挂客户的历史线索挂到对应客户
    await queryRunner.query(`
      UPDATE \`leads\` l
      JOIN \`contacts\` c
        ON l.\`contactName\` = c.\`name\`
       AND ((l.\`teamId\` = c.\`teamId\`) OR (l.\`teamId\` IS NULL AND c.\`teamId\` IS NULL))
      SET l.\`contactId\` = c.\`id\`
      WHERE l.\`contactId\` IS NULL AND l.\`contactName\` IS NOT NULL AND l.\`contactName\` <> ''
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const hasContactId = await queryRunner.hasColumn('leads', 'contactId');
    if (hasContactId) {
      await queryRunner.query(`ALTER TABLE \`leads\` DROP COLUMN \`contactId\``);
    }
    await queryRunner.query(`DROP TABLE IF EXISTS \`contacts\``);
  }
}
