import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { weekStart, weekMillis, selectWeek, debuts } from '../src/server/events.mjs';
import { pairing,playerRoute } from '../scripts/lan.mjs';

test('北京周一零点换周，跨年也连续',()=>{
  const start=Date.parse('2026-12-28T00:00:00+08:00');
  assert.equal(weekStart(start-1),start-weekMillis);
  assert.equal(weekStart(start),start);
  assert.equal(weekStart(Date.parse('2027-01-03T23:59:59+08:00')),start);
  assert.equal(weekStart(start+weekMillis),start+weekMillis);
});

test('周赛锁定项目、优先排期，下架或换赛制时重新选择',()=>{
  const db=new DatabaseSync(':memory:');
  try {
    db.exec('CREATE TABLE weekly_events(starts_at INTEGER PRIMARY KEY,slug TEXT,ruleset TEXT,revision TEXT)');
    const games=['a','b','c'].map(slug=>({slug,ruleset:'one'}));
    const now=Date.parse('2026-12-15T02:00:00Z');
    assert.equal(selectWeek(db,[],now),null);
    const first=selectWeek(db,games,now);
    assert.equal(selectWeek(db,[...games].reverse(),now+1000),first);
    const second=selectWeek(db,games,now+weekMillis);
    assert.notEqual(second.slug,first.slug);
    const next=weekStart(now)+2*weekMillis;
    db.prepare("INSERT INTO weekly_events VALUES(?,'a','one','scheduled')").run(next);
    assert.equal(selectWeek(db,games,next).slug,'a');
    const other=selectWeek(db,games.slice(1),next);
    assert.notEqual(other.slug,'a');
    assert.equal(selectWeek(db,[{slug:other.slug,ruleset:'two'}],next).ruleset,'two');
    assert.equal(db.prepare('SELECT count(*) n FROM weekly_events').get().n,3);
  } finally { db.close(); }
});

test('新游使用首次发布时间，排除草稿和下架作品',()=>{
  const db=new DatabaseSync(':memory:');
  try {
    db.exec(`CREATE TABLE game_versions(slug TEXT, published_at INTEGER);
      CREATE TABLE games(slug TEXT,current_version TEXT);
      CREATE TABLE game_operations(slug TEXT,hidden INTEGER);
      INSERT INTO game_versions VALUES('old',1),('old',7),('new',5),('hidden',6),('draft',NULL);
      INSERT INTO games VALUES('old','v2'),('new','v1'),('hidden','v1'),('draft',NULL);
      INSERT INTO game_operations VALUES('hidden',1);`);
    assert.deepEqual(debuts(db),[{slug:'new',at:5},{slug:'old',at:1}]);
  } finally {db.close();}
});

test('二维码仅含局域网入口，公开新页面不开放后台',()=>{
  const qr=pairing('192.168.1.7');
  assert.equal(qr.url,'http://192.168.1.7:4333/');
  assert.ok(qr.page.includes(qr.url) && qr.page.includes('<svg') && qr.terminal.length>100);
  assert.throws(()=>pairing('8.8.8.8'));
  for (const path of ['/shuffle','/weekly','/api/play/weekly','/new','/collections','/collections/break'])
    assert.ok(playerRoute('GET',path));
  for (const path of ['/pair','/admin/collections','/admin/manage/collections','/collections/../admin'])
    assert.equal(playerRoute('GET',path),false);
});
