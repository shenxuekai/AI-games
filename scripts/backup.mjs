import { backupDir } from './app-env.mjs';
import { createBackup, dailyBackup, holdDatabaseLock, listBackups, restoreBackup } from './backups.mjs';

const [action, name, ...extra] = process.argv.slice(2);
try {
  if (extra.length || (action !== 'restore' && name) || !['list', 'create', 'daily', 'restore'].includes(action)) {
    throw new Error('用法：npm run backup、npm run backup:list 或 npm run restore -- <备份文件名>');
  }
  if (action === 'list') {
    console.log(backupDir);
    console.log(listBackups().join('\n') || '暂无备份');
  } else {
    const lock = holdDatabaseLock(action);
    try {
      if (action === 'restore') await restoreBackup(name);
      if (action === 'create') console.log('已备份', await createBackup());
      if (action === 'daily') console.log('每日备份已就绪', await dailyBackup());
    } finally {
      lock.close();
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
