import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { unzipSync } from 'fflate';
import { beijingDay, dayStart, popularGames, playStats, recentGames } from '../src/server/play-stats.mjs';
import { collection } from '../src/server/collection.mjs';
import { archives } from '../src/shared/collection-digests.mjs';
import { sdkSource } from '../src/shared/game-protocol.mjs';

test('十二款轻游的 ZIP、入口、脚本和接入协议与审核版本一致', () => {
  const sha = b => createHash('sha256').update(b).digest('hex');
  assert.equal(new Set(collection.map(g => g.fields.slug)).size,12);
  for (const {fields,ranked} of collection) {
    const dir = new URL('../examples/collection/',import.meta.url);
    const zip = readFileSync(new URL(fields.slug + '.zip',dir));
    assert.equal(sha(zip),archives[fields.slug]);
    const {'index.html':html,...files} = unzipSync(zip);
    assert.equal(sha(html),ranked.entry);
    assert.ok(new TextDecoder().decode(html).includes('data-game="' + fields.slug + '"'));
    assert.deepEqual(Object.keys(files).sort(),Object.keys(ranked.scripts).sort());
    for (const [file,bytes] of Object.entries(files)) {
      assert.equal(sha(bytes),ranked.scripts[file]);
      const src = file === 'youzuoji.js' ? sdkSource : readFileSync(new URL(file,dir),'utf8');
      assert.equal(sha(src.replaceAll('\r\n','\n')),sha(bytes));
    }
    assert.equal(ranked.board.scoreOrder,fields.score_order);
    assert.equal(ranked.board.unit,fields.score_unit);
    for (const proof of [null, {seed:0,actions:[[0,1]]}, {seed:1,actions:[[2,1]]}, {seed:1,actions:[[-1,0]]},
      {seed:1,actions:[[0,500]]}, {seed:1,actions:[]}, {seed:1,actions:Array(801).fill([0,1])}])
      assert.equal(ranked.replay(proof,1),null,fields.slug);
  }
});

test('服务端按动作复算，拒绝未通关、额外操作、倒序时刻与提前结算', () => {
  const run = (slug,actions,elapsed=3600000) =>
    collection.find(g=>g.fields.slug===slug).ranked.replay({seed:561,score:99999,actions},elapsed);
  const clicks = [1,4,8,0,3,7,10,0,2,5,8,11,14].map((n,i)=>[100*i,n]);
  assert.equal(run('lantern-lane',clicks),13);
  assert.equal(run('lantern-lane',clicks.slice(1)),null);
  assert.equal(run('lantern-lane',[...clicks,[1300,1]]),null);
  assert.equal(run('lantern-lane',clicks,1199),null);
  assert.equal(run('ice-post',[1,2,1,0,1,0,3,3,2,1,0].map((n,i)=>[i,n])),11);
  assert.equal(run('reef-rescue',[[0,0],[100,1],[20000,99]]),null);
  assert.equal(run('reef-rescue',[[19999,99]]),null);
  assert.equal(run('reef-rescue',[[20000,99]]),0);
  assert.equal(run('pollen-wind',[[300,1],[200,0],[18000,99]]),null);
  assert.equal(run('sail-code',[[0,0],[99,1],[20000,99]]),null);
  assert.equal(run('echo-isles',[[1,0]]),null);
});

test('旧计分表升级后仍能记挑战，热门榜七日边界、并列、下架与跨账号隔离', async t => {
  const dir = mkdtempSync(join(tmpdir(),'youzuoji-discovery-'));
  process.env.AIGAMES_DATA_DIR = dir;
  const old = new DatabaseSync(join(dir,'arcade.sqlite'));
  old.exec('CREATE TABLE ranked_scores (round_hash TEXT PRIMARY KEY, player_id TEXT, score INTEGER CHECK (score > 0), accepted_at INTEGER)');
  old.close();
  const db = (await import('../src/server/database.mjs')).database();
  t.after(() => { db.close(); rmSync(dir,{recursive:true,maxRetries:3}); });
  const hour = 3600000, start=Date.parse('2026-12-14T00:00:00+08:00'), now=start+hour;
  const from = start - 144*hour;
  assert.equal(dayStart(beijingDay(now)),start);
  assert.equal(beijingDay(start-1),beijingDay(now)-1);
  assert.equal(dayStart(beijingDay(now)-6),from);
  assert.deepEqual(popularGames(db,now),[]);
  db.exec(`
    INSERT INTO players VALUES ('p','p1','玩家甲','',''),('q','q1','玩家乙','','');
    INSERT INTO games(slug) VALUES ('a'), ('b'), ('c'), ('hidden'), ('draft');
    INSERT INTO game_versions(id,slug,title,category,input_mode,description,instructions,
      score_unit,score_order,ruleset,filename,html,preview_token,created_at)
      SELECT slug,slug,slug,'解谜','鼠标','','','步','asc','v1','',X'00','',0 FROM games;
    UPDATE games SET current_version=slug WHERE slug!='draft';
    INSERT INTO game_operations (slug,hidden) VALUES ('hidden',1);
    INSERT INTO ranked_game_versions VALUES ('a'),('b');
    INSERT INTO ranked_rounds VALUES ('guest','a',null,0), ('signed','b','p',0);
    INSERT INTO ranked_scores VALUES ('guest','p',0,${start+5}),('signed','p',7,${now});
    INSERT INTO recent_games VALUES ('p','b',${start+10});
    INSERT INTO game_play_hours VALUES
      (${from-hour},'a','',100), (${from},'a','',3),
      (${start},'b','p',1), (${start},'b','q',2), (${now},'c','',1),
      (${now},'hidden','',80), (${now},'draft','',50), (${now+hour},'c','',5);
    INSERT INTO daily_completions VALUES ('p',1,'a','guest');
    INSERT OR IGNORE INTO daily_completions VALUES ('p',1,'b','signed');
  `);
  assert.deepEqual(popularGames(db,now),[
    {slug:'a',plays:3,position:1}, {slug:'b',plays:3,position:1}, {slug:'c',plays:1,position:3},
  ]);
  assert.deepEqual(playStats(db,'p'),{plays:2,games:2,scores:2,boards:2,days:1});
  assert.deepEqual(playStats(db,'q'),{plays:2,games:1,scores:0,boards:0,days:0});
  assert.deepEqual(recentGames(db,'p'),['b','a']);
  assert.deepEqual(recentGames(db,'q'),['b']);
  db.exec("INSERT INTO game_operations (slug,hidden) VALUES ('b',1)");
  assert.deepEqual(recentGames(db,'p'),['a']);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  // A second game, a different ruleset or a submission after midnight cannot replace
  // the withdrawn result. A valid same-day attempt on the same board can.
  const today=beijingDay(start);
  db.prepare('UPDATE daily_completions SET day=?').run(today);
  db.exec(`
    INSERT INTO score_decisions VALUES ('guest',1,'a');
    INSERT INTO game_versions(id,slug,title,category,input_mode,description,instructions,
      score_unit,score_order,ruleset,filename,html,preview_token,created_at)
      VALUES ('a2','a','a','解谜','鼠标','','','步','asc','v2','',X'00','',0);
    INSERT INTO ranked_game_versions VALUES ('a2');
    INSERT INTO ranked_rounds VALUES ('next','a','p',0), ('new','a2','p',0);
    INSERT INTO ranked_scores VALUES ('next','p',1,${start+24*hour}),('new','p',2,${now});
  `);
  assert.equal(playStats(db,'p').days,0);
  assert.equal(playStats(db,'p').scores,3);
  db.exec(`INSERT INTO ranked_rounds VALUES ('again','a','p',0);
    INSERT INTO ranked_scores VALUES ('again','p',3,${start+24*hour-1});`);
  assert.equal(playStats(db,'p').days,1);
  db.exec("INSERT INTO score_decisions VALUES ('again',1,'b')");
  assert.equal(playStats(db,'p').days,0);
  db.exec("UPDATE score_decisions SET withdrawn=0 WHERE round_hash='guest'");
  assert.equal(playStats(db,'p').days,1);
  assert.equal(db.prepare('SELECT count(*) AS n FROM ranked_scores').get().n,5);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});
