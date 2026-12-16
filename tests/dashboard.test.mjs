import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

test('看板按北京时间分组，跨游戏去重，已清理的对局仍保留开局计数', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'youzuoji-stats-'));
  process.env.AIGAMES_DATA_DIR = dir;
  const { database } = await import('../src/server/database.mjs');
  const { dashboardStats } = await import('../src/server/dashboard.ts');
  const db = database();
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const hour = 3600_000;
  const day = 24 * hour;
  const today = Date.parse('2026-12-13T00:00:00+08:00');
  const now = today + 9 * hour + 17_000;
  const blank = dashboardStats(7, 1, now);
  assert.equal(blank.games.length, 0);
  assert.equal(blank.trend.length, 7);
  assert.ok(blank.trend.every(point => point.plays === 0 && point.active === 0));

  db.exec(`
    INSERT INTO players VALUES ('p', 'p1', '阿蓝', '', ''), ('q', 'p2', '小花', '', '');
    INSERT INTO games(slug) VALUES ('a'), ('b'), ('draft');
    INSERT INTO game_versions(id, slug, title, category, input_mode, description, instructions,
      score_unit, score_order, ruleset, filename, html, preview_token, created_at)
    SELECT slug, slug, slug, '解谜', '鼠标', '', '', '步', 'asc', 'v1', '', X'00', '', 0 FROM games;
    UPDATE games SET current_version = slug WHERE slug != 'draft';
    INSERT INTO ranked_game_versions VALUES ('a'), ('b');
  `);
  const insert = db.prepare('INSERT INTO ranked_rounds VALUES (?, ?, ?, ?)');
  insert.run('yesterday', 'a', 'p', today - 1 + hour);
  insert.run('guest', 'a', null, today + hour);
  insert.run('other-game', 'b', 'p', today + 2 * hour);
  insert.run('again', 'b', 'p', today + 2 * hour + 123);
  insert.run('last-week', 'b', null, today - 6 * day + hour - 1);
  db.prepare('INSERT INTO ranked_scores VALUES (?, ?, ?, ?)').run('guest', 'q', 0, today + hour - 1);
  db.prepare('INSERT INTO ranked_scores VALUES (?, ?, ?, ?)').run('other-game', 'p', 5, today + 2 * hour);
  // Simulate an existing DB from before the dashboard. Only the test DB has this table removed.
  db.exec('DROP TABLE game_play_hours');
  for (const migration of ['first', 'restart']) {
    const source = await import(`../src/server/database.mjs?${migration}`);
    source.database().close();
  }
  db.exec("DELETE FROM ranked_rounds WHERE token_hash NOT IN (SELECT round_hash FROM ranked_scores)");
  const reject = db.prepare('INSERT INTO score_rejections VALUES (?, ?, ?, ?, ?)');
  reject.run(today, 'p', 'b', 'invalid_proof', 4);
  reject.run(today + 60_000, 'q', '', 'unknown_round', 2);
  reject.run(today - 60_000, 'q', '', 'unknown_round', 3);

  const current = dashboardStats(1, 100, now);
  assert.deepEqual(current.totals, { plays: 3, guests: 1, active: 2, scores: 2, rejections: 6, groups: 2 });
  assert.equal(current.from, today);
  assert.equal(current.page, 1);
  assert.equal(current.unassigned, 2);
  assert.equal(current.records[0].nickname, '小花');
  assert.equal(current.records[0].title, null);
  assert.equal(current.records[1].occurrences, 4);
  assert.equal(current.trend.length, 10);
  assert.deepEqual(current.trend.slice(0, 3).map(p => [p.plays, p.scores, p.active]), [[1, 1, 1], [2, 0, 1], [0, 1, 1]]);
  const week = dashboardStats(7, 0, now);
  assert.equal(week.totals.active, 2);
  assert.equal(week.totals.rejections, 9);
  assert.deepEqual(week.games.map(g => [g.slug, g.plays, g.active]).sort(), [['a', 2, 2], ['b', 2, 1]]);
  assert.deepEqual(week.trend.map(p => p.plays), [0, 0, 0, 0, 0, 1, 3]);
  assert.equal(dashboardStats(30, 1, now).totals.plays, 5);
});
