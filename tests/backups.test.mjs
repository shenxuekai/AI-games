import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

test('在线备份、北京时间轮换及恢复保护', async t => {
  const workspace = mkdtempSync(join(tmpdir(), 'youzuoji-backup-'));
  t.after(() => rmSync(workspace, { recursive: true, force: true, maxRetries: 3 }));
  const data = join(workspace, 'data');
  const backups = join(workspace, 'backups');
  process.env.AIGAMES_DATA_DIR = data;
  process.env.AIGAMES_BACKUP_DIR = backups;
  process.env.AIGAMES_ENV_FILE = join(workspace, 'test.env');
  writeFileSync(process.env.AIGAMES_ENV_FILE, '');
  const { database } = await import('../src/server/database.mjs');
  const { dailyBackup, listBackups, holdDatabaseLock } = await import('../scripts/backups.mjs');
  const cli = fileURLToPath(new URL('../scripts/backup.mjs', import.meta.url));
  function run(...args) {
    return spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', timeout: 15_000 });
  }
  function gamesIn(path) {
    const db = new DatabaseSync(path, { readOnly: true });
    try {
      return db.prepare('SELECT slug FROM games ORDER BY slug').all().map(row => row.slug);
    } finally {
      db.close();
    }
  }

  const lock = holdDatabaseLock('serve');
  const db = database();
  let manual;
  try {
    db.exec("PRAGMA wal_autocheckpoint = 0; INSERT INTO games(slug) VALUES ('old')");
    process.env.MAIL_ENABLED='true';
    const {issueCode}=await import('../src/server/mail-codes.mjs');
    issueCode(db,{email:'snapshot@example.test',purpose:'registration'},'local');
    const saved = run('create');
    assert.equal(saved.status, 0, saved.stderr);
    manual = listBackups().find(name => name.startsWith('arcade-manual-'));
    assert.deepEqual(gamesIn(join(backups, manual)), ['old']);
    const snapshot=new DatabaseSync(join(backups,manual),{readOnly:true});
    try {
      assert.equal(snapshot.prepare('SELECT count(*) n FROM email_challenges').get().n,0);
      assert.equal(db.prepare('SELECT count(*) n FROM email_challenges WHERE payload IS NOT NULL').get().n,1);
    } finally {snapshot.close();}
    assert.match(run('restore', manual).stderr, /数据库正在使用/);

    // This instant is the next calendar day in Beijing.
    const start = Date.parse('2026-12-24T20:00:00Z');
    for (let day = 0; day < 9; day++) await dailyBackup(start + day * 86_400_000);
    const daily = listBackups().filter(name => name.startsWith('arcade-daily-'));
    assert.equal(daily.length, 7);
    assert.equal(daily.at(-1), 'arcade-daily-2026-12-27.sqlite');
    assert.equal(daily[0], 'arcade-daily-2027-01-02.sqlite');
    db.exec("INSERT INTO games(slug) VALUES ('new')");
    const today = await dailyBackup(start + 8 * 86_400_000);
    assert.deepEqual(gamesIn(today), ['old']);
  } finally {
    db.close();
    lock.close();
  }

  const live = join(data, 'arcade.sqlite');
  writeFileSync(join(backups, 'arcade-broken.sqlite'), 'broken');
  assert.notEqual(run('restore', 'arcade-broken.sqlite').status, 0);
  assert.notEqual(run('restore', '../arcade.sqlite').status, 0);
  assert.deepEqual(gamesIn(live), ['new', 'old']);
  const restored = run('restore', manual);
  assert.equal(restored.status, 0, restored.stderr);
  assert.deepEqual(gamesIn(live), ['old']);
  const rollback = listBackups().find(name => name.startsWith('arcade-before-restore-'));
  assert.deepEqual(gamesIn(join(backups, rollback)), ['new', 'old']);

  process.env.AIGAMES_DATA_DIR = join(workspace, 'fresh');
  const fresh = run('restore', rollback);
  assert.equal(fresh.status, 0, fresh.stderr);
  assert.deepEqual(gamesIn(join(workspace, 'fresh', 'arcade.sqlite')), ['new', 'old']);
});
