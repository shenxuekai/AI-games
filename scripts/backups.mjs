import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, unlinkSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { backupDir, dataDir, root } from './app-env.mjs';

const databaseFile = join(dataDir, 'arcade.sqlite');
const dayMillis = 86_400_000;
const beijingOffset = 8 * 3_600_000;
const dailyPattern = /^arcade-daily-(\d{4}-\d{2}-\d{2})\.sqlite$/;

// Use a separate rollback-journal database for process locks. The live WAL stays writable.
// SQLite releases these locks even if the process is killed.
export function holdDatabaseLock(operation) {
  mkdirSync(dataDir, { recursive: true });
  const lock = new DatabaseSync(join(dataDir, '.maintenance.sqlite'));
  try {
    if (operation === 'serve') lock.exec('BEGIN; SELECT count(*) FROM sqlite_schema');
    else if (operation === 'restore') lock.exec('BEGIN EXCLUSIVE');
    else lock.exec('BEGIN IMMEDIATE');
    return lock;
  } catch (error) {
    lock.close();
    if (error.errcode === 5) throw new Error('数据库正在使用，请先停止服务或等待备份操作结束。');
    throw error;
  }
}

export function listBackups() {
  if (!existsSync(backupDir)) return [];
  return readdirSync(backupDir, { withFileTypes: true })
    .filter(entry => entry.isFile() && /^arcade-[\w.-]+\.sqlite$/.test(entry.name))
    .map(entry => entry.name).sort().reverse();
}

function verify(db) {
  if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok'
    || db.prepare('PRAGMA foreign_key_check').get()) {
    throw new Error('备份未通过 SQLite 完整性或外键检查。');
  }
  // An unrelated or empty SQLite file can also pass integrity_check.
  db.prepare('SELECT id, salt, digest FROM admin LIMIT 0');
  db.prepare('SELECT slug, current_version FROM games LIMIT 0');
  db.prepare('SELECT id, slug, html, ruleset FROM game_versions LIMIT 0');
  db.prepare('SELECT version_id, path, body FROM game_version_files LIMIT 0');
  db.prepare('SELECT id, nickname, login_name, salt, digest FROM players LIMIT 0');
  db.prepare('SELECT token_hash, version_id FROM ranked_rounds LIMIT 0');
  db.prepare('SELECT round_hash, player_id, score, accepted_at FROM ranked_scores LIMIT 0');
}

function makeStandalone(file, snapshot = false) {
  const db = new DatabaseSync(file);
  try {
    if (db.prepare('PRAGMA journal_mode = DELETE').get().journal_mode !== 'delete') {
      throw new Error('无法合并 SQLite 写入日志，请先停止数据库的其他使用者。');
    }
    // Only change the staged copy. Restoring it must never replay an email or revive a code.
    if (snapshot && db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='email_challenges'").get()) {
      db.exec('PRAGMA secure_delete = ON; DELETE FROM email_challenges');
    }
    verify(db);
  } finally {
    db.close();
  }
}

// Stage on the destination filesystem. Only a verified, self-contained file is published.
async function copySnapshot(source, destination, beforePublish) {
  const directory = dirname(destination);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const staging = mkdtempSync(join(directory, '.snapshot-'));
  const temporary = join(staging, 'arcade.sqlite');
  try {
    const db = new DatabaseSync(source, { readOnly: true });
    try {
      db.exec('PRAGMA busy_timeout = 5000');
      await backup(db, temporary);
    } finally {
      db.close();
    }
    makeStandalone(temporary, true);
    chmodSync(temporary, 0o600);
    if (beforePublish) await beforePublish();
    renameSync(temporary, destination);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

export async function createBackup(kind = 'manual') {
  const timestamp = new Date().toISOString().replaceAll(':', '-');
  const file = join(backupDir, `arcade-${kind}-${timestamp}-${randomUUID().slice(0, 8)}.sqlite`);
  await copySnapshot(databaseFile, file);
  return file;
}

export async function restoreBackup(name) {
  if (!name || !listBackups().includes(name)) {
    throw new Error('请从 npm run backup:list 选择一个已有的备份文件名。');
  }
  await copySnapshot(join(backupDir, name), databaseFile, async () => {
    if (existsSync(databaseFile)) {
      const previous = await createBackup('before-restore');
      console.log('恢复前备份', previous);
      makeStandalone(databaseFile);
    }
    for (const suffix of ['-wal', '-shm', '-journal']) {
      if (existsSync(databaseFile + suffix)) throw new Error('检测到未合并的 SQLite 日志，已取消恢复。');
    }
  });
  console.log('已恢复', name);
}

function beijingDay(now) {
  return new Date(now + beijingOffset).toISOString().slice(0, 10);
}

export async function dailyBackup(now = Date.now()) {
  const file = join(backupDir, `arcade-daily-${beijingDay(now)}.sqlite`);
  if (!existsSync(file)) await copySnapshot(databaseFile, file);
  else {
    const db = new DatabaseSync(file, { readOnly: true });
    try {
      verify(db);
    } finally {
      db.close();
    }
  }

  const oldest = beijingDay(now - 6 * dayMillis);
  for (const name of listBackups()) {
    const daily = dailyPattern.exec(name);
    if (daily && daily[1] < oldest) unlinkSync(join(backupDir, name));
  }
  return file;
}

export function scheduleBackups() {
  let completedDay;
  let running = false;
  function check() {
    const now = Date.now();
    const today = beijingDay(now);
    if (running || completedDay === today || new Date(now + beijingOffset).getUTCHours() < 3) return;
    running = true;
    // Keep synchronous integrity checks off the game asset server's event loop.
    execFile(process.execPath, [join(root, 'scripts', 'backup.mjs'), 'daily'], { windowsHide: true },
      (error, stdout) => {
        running = false;
        if (error) {
          console.error('自动备份失败，一分钟后重试', error.message);
          return;
        }
        completedDay = today;
        console.log(stdout.trim());
      });
  }
  check();
  return setInterval(check, 60_000).unref();
}
