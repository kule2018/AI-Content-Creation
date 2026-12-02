import 'reflect-metadata';
import { AppDataSource } from './data-source';

/**
 * 迁移执行入口（编译后运行，避免依赖 ts-node）：
 *   npm run migration:run      应用未执行的迁移
 *   npm run migration:revert   回滚最后一个迁移
 *   npm run migration:show     查看迁移状态
 *
 * 生产环境建议：DB_SYNC=false + 部署前执行 migration:run，
 * 让表结构变更可审计、可回滚，而不是靠 synchronize 自动改表。
 */
async function main(): Promise<void> {
  const action = process.argv[2] || 'run';
  await AppDataSource.initialize();

  try {
    if (action === 'revert') {
      await AppDataSource.undoLastMigration({ transaction: 'all' });
      console.log('[migration] 已回滚最后一个迁移');
    } else if (action === 'show') {
      const pending = await AppDataSource.showMigrations();
      console.log(`[migration] ${pending ? '存在未执行的迁移' : '所有迁移均已执行'}`);
    } else {
      const applied = await AppDataSource.runMigrations({ transaction: 'all' });
      console.log(
        applied.length
          ? `[migration] 已执行 ${applied.length} 个迁移：${applied.map((m) => m.name).join(', ')}`
          : '[migration] 没有待执行的迁移',
      );
    }
  } finally {
    await AppDataSource.destroy();
  }
}

main().catch((err) => {
  console.error('[migration] 执行失败：', err?.message || err);
  process.exitCode = 1;
});
