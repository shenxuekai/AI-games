import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('旧 SQLite 可重复升级，零分、历史版本、下架状态、收藏、封面和反馈均保留', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'youzuoji-community-'));
  process.env.AIGAMES_DATA_DIR = dir;
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  const db = (await import('../src/server/database.mjs')).database();
  try {
    // Reproduce the schema before this release in the isolated test database.
    db.exec(`
      DROP TABLE game_operations;
      DROP TABLE game_covers;
      DROP TABLE player_favorites;
      DROP TABLE game_feedback;
      DROP INDEX player_scores;
      INSERT INTO players VALUES ('p', 'p1', '玩家', '', '');
      INSERT INTO games(slug) VALUES ('g');
      INSERT INTO game_versions(id, slug, title, category, input_mode, description, instructions,
        score_unit, score_order, ruleset, filename, html, preview_token, created_at, published_at)
      VALUES ('old', 'g', '旧版', '休闲', '鼠标', '', '', '分', 'desc', 'v1', '', X'00', '', 1, 1),
             ('new', 'g', '新版', '休闲', '鼠标', '', '', '分', 'desc', 'v1', '', X'01', '', 2, 2);
      UPDATE games SET current_version = 'new';
      INSERT INTO ranked_game_versions VALUES ('old');
      INSERT INTO ranked_rounds VALUES ('t', 'old', 'p', 0);
      INSERT INTO ranked_scores VALUES ('t', 'p', 0, 0);
    `);
  } finally { db.close(); }
  for (const mode of ['upgrade', 'restart']) {
    const next = (await import('../src/server/database.mjs?' + mode)).database();
    try {
      assert.equal(next.prepare('SELECT score FROM ranked_scores').get().score, 0);
      assert.equal(next.prepare('SELECT current_version FROM games').get().current_version, 'new');
      assert.equal(next.prepare('SELECT count(*) n FROM game_versions').get().n, 2);
      if (mode === 'upgrade') {
        assert.equal(next.prepare('SELECT count(*) n FROM game_operations').get().n, 0);
        next.exec(`
          INSERT INTO game_operations (slug, hidden) VALUES ('g', 1);
          INSERT INTO game_covers VALUES ('g', 'digest', X'01');
          INSERT INTO player_favorites VALUES ('p', 'g', 1);
          INSERT INTO game_feedback (version_id, player_id, kind, content, created_at, updated_at)
            VALUES ('old', 'p', 'bug', '旧版报错', 1, 1);
        `);
        assert.throws(() => next.exec('UPDATE game_operations SET featured = 2'), /CHECK/);
      }
      assert.equal(next.prepare('SELECT hidden FROM game_operations').get().hidden, 1);
      assert.equal(next.prepare('SELECT digest FROM game_covers').get().digest, 'digest');
      assert.equal(next.prepare('SELECT player_id FROM player_favorites').get().player_id, 'p');
      assert.equal(next.prepare('SELECT version_id FROM game_feedback').get().version_id, 'old');
      assert.deepEqual(next.prepare('PRAGMA foreign_key_check').all(), []);
    } finally { next.close(); }
  }
});
