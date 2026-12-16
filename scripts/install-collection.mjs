import './app-env.mjs';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
import { database } from '../src/server/database.mjs';
import { collection } from '../src/server/collection.mjs';
import { archives } from '../src/shared/collection-digests.mjs';
import { storeVersion, setPublished } from '../src/server/version-store.mjs';
import { holdDatabaseLock } from './backups.mjs';

if (process.argv.length > 2) throw new Error('此命令只安装内置的十二款作品，不接受外部文件。');
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const checked = collection.map(({ fields, ranked }) => {
  const filename = fields.slug + '.zip';
  const zip = readFileSync(new URL('../examples/collection/' + filename, import.meta.url));
  if (hash(zip) !== archives[fields.slug]) throw new Error('游戏包未通过校验 ' + filename);
  const { 'index.html': html, ...files } = unzipSync(zip);
  if (hash(html) !== ranked.entry || Object.keys(files).length !== Object.keys(ranked.scripts).length ||
      !Object.entries(ranked.scripts).every(([name, digest]) => hash(files[name]) === digest))
    throw new Error('游戏资源未通过校验 ' + filename);
  return { fields, filename, html, files: Object.entries(files) };
});

// Offline content migration. Never replace a draft, an edited game or an operator's visibility settings.
const lock = holdDatabaseLock('restore');
try {
  const db = database();
  if (!db.prepare('SELECT 1 FROM admin').get()) throw new Error('请先在管理后台设置管理员口令。');
  const added = [];
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const { fields, filename, html, files } of checked) {
      if (db.prepare('SELECT 1 FROM games WHERE slug = ?').get(fields.slug)) continue;
      const id = storeVersion(db, fields, filename, html, files, true);
      setPublished(db, id, fields.slug);
      added.push(fields.title);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  console.log('新增作品', added.length, added.join('、'), '已跳过', checked.length - added.length);
  db.close();
} finally { lock.close(); }
