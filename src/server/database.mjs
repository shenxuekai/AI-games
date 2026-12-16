import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { dataDirectory, hourMillis, roundMillis } from './config.mjs';

/** @type {DatabaseSync | undefined} */
let connection;

const rankedScoresTable = `
  CREATE TABLE IF NOT EXISTS ranked_scores (
    round_hash TEXT PRIMARY KEY NOT NULL REFERENCES ranked_rounds (token_hash),
    player_id TEXT NOT NULL REFERENCES players (id),
    score INTEGER NOT NULL CHECK (score >= 0),
    accepted_at INTEGER NOT NULL
  );
`;

/** @param {DatabaseSync} db */
function allowZeroScores(db) {
  const legacyTable = db.prepare(`
    SELECT 1 FROM sqlite_schema WHERE name = 'ranked_scores' AND instr(sql, 'CHECK (score > 0)') > 0
  `);
  if (!legacyTable.get()) return;
  db.exec('BEGIN IMMEDIATE');
  try {
    if (legacyTable.get()) {
      db.exec(`
        ALTER TABLE ranked_scores RENAME TO ranked_scores_positive;
        ${rankedScoresTable}
        INSERT INTO ranked_scores (round_hash, player_id, score, accepted_at)
          SELECT round_hash, player_id, score, accepted_at FROM ranked_scores_positive;
        DROP TABLE ranked_scores_positive;
      `);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

// The old schema only retained accepted rounds and tickets that had not yet been swept.
// Backfill those once, before the next start has a chance to remove expired tickets.
/** @param {DatabaseSync} db */
function createPlayHistory(db) {
  const exists = db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'game_play_hours'");
  if (exists.get()) return;
  db.exec('BEGIN IMMEDIATE');
  try {
    if (!exists.get()) {
      db.exec(`
        CREATE TABLE game_play_hours (
          hour INTEGER NOT NULL,
          game_slug TEXT NOT NULL REFERENCES games (slug),
          player_id TEXT NOT NULL,
          plays INTEGER NOT NULL CHECK (plays > 0),
          PRIMARY KEY (hour, game_slug, player_id)
        ) WITHOUT ROWID;

        INSERT INTO game_play_hours (hour, game_slug, player_id, plays)
        SELECT (r.expires_at - ${roundMillis}) / ${hourMillis} * ${hourMillis}, v.slug,
          coalesce(r.player_id, ''), count(*)
        FROM ranked_rounds r JOIN game_versions v ON v.id = r.version_id
        GROUP BY 1, 2, 3;
      `);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function database() {
  if (connection) return connection;

  mkdirSync(dataDirectory, { recursive: true });
  const db = new DatabaseSync(join(dataDirectory, 'arcade.sqlite'));
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS admin (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      salt TEXT NOT NULL,
      digest TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_sessions (
      token_hash TEXT PRIMARY KEY,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS games (
      slug TEXT PRIMARY KEY,
      current_version TEXT,
      FOREIGN KEY (slug, current_version) REFERENCES game_versions (slug, id)
    );

    CREATE TABLE IF NOT EXISTS game_versions (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL REFERENCES games (slug),
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      input_mode TEXT NOT NULL,
      description TEXT NOT NULL,
      instructions TEXT NOT NULL,
      score_unit TEXT NOT NULL,
      score_order TEXT NOT NULL CHECK (score_order IN ('asc', 'desc')),
      ruleset TEXT NOT NULL,
      filename TEXT NOT NULL,
      html BLOB NOT NULL,
      preview_token TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      published_at INTEGER,
      UNIQUE (slug, id)
    );

    CREATE TABLE IF NOT EXISTS game_version_files (
      version_id TEXT NOT NULL REFERENCES game_versions (id) ON DELETE CASCADE,
      path TEXT NOT NULL,
      body BLOB NOT NULL,
      PRIMARY KEY (version_id, path)
    );

    CREATE TABLE IF NOT EXISTS game_version_sources (
      version_id TEXT PRIMARY KEY REFERENCES game_versions (id) ON DELETE CASCADE,
      author TEXT NOT NULL,
      original_url TEXT NOT NULL,
      license TEXT NOT NULL,
      ai_tool TEXT
    );

    CREATE TABLE IF NOT EXISTS ranked_game_versions (
      version_id TEXT PRIMARY KEY NOT NULL REFERENCES game_versions (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS board_definitions (
      version_id TEXT PRIMARY KEY REFERENCES ranked_game_versions(version_id) ON DELETE CASCADE,
      definition TEXT NOT NULL
    ) WITHOUT ROWID;

    CREATE TABLE IF NOT EXISTS game_operations (
      slug TEXT PRIMARY KEY NOT NULL REFERENCES games (slug),
      hidden INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0, 1)),
      featured INTEGER UNIQUE CHECK (featured IS NULL OR (featured BETWEEN 1 AND 3 AND hidden = 0))
    );

    CREATE TABLE IF NOT EXISTS game_covers (
      slug TEXT PRIMARY KEY NOT NULL REFERENCES games (slug),
      digest TEXT NOT NULL,
      webp BLOB NOT NULL
    );

    CREATE TABLE IF NOT EXISTS players (
      id TEXT PRIMARY KEY NOT NULL,
      login_name TEXT NOT NULL UNIQUE,
      nickname TEXT NOT NULL,
      salt TEXT NOT NULL,
      digest TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS player_sessions (
      token_hash TEXT PRIMARY KEY NOT NULL,
      player_id TEXT NOT NULL REFERENCES players (id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_by_owner ON player_sessions(player_id,expires_at);
    CREATE TABLE IF NOT EXISTS player_devices (
      session_hash TEXT PRIMARY KEY REFERENCES player_sessions(token_hash) ON DELETE CASCADE,
      device_id TEXT NOT NULL UNIQUE,
      label TEXT NOT NULL,
      issued_at INTEGER NOT NULL,
      last_seen INTEGER NOT NULL
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS player_recovery (
      player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
      code_hash TEXT NOT NULL,
      issued_at INTEGER NOT NULL
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS player_emails (
      player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
      email TEXT UNIQUE NOT NULL,
      verified_at INTEGER NOT NULL
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS email_challenges (
      id TEXT PRIMARY KEY,
      email_key TEXT NOT NULL, ip_key TEXT NOT NULL,
      purpose TEXT NOT NULL CHECK (purpose IN ('registration','recovery','binding')),
      player_id TEXT REFERENCES players(id) ON DELETE CASCADE,
      digest TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
      failures INTEGER NOT NULL DEFAULT 0, consumed_at INTEGER, invalidated_at INTEGER,
      delivery TEXT NOT NULL CHECK (delivery IN ('pending','sending','sent','failed','skipped','cancelled')),
      payload BLOB, attempts INTEGER NOT NULL DEFAULT 0, due_at INTEGER NOT NULL,
      error_type TEXT
    );
    CREATE INDEX IF NOT EXISTS mail_by_recipient ON email_challenges(email_key, created_at DESC);
    CREATE INDEX IF NOT EXISTS mail_by_ip ON email_challenges(ip_key, created_at DESC);
    CREATE INDEX IF NOT EXISTS mail_by_time ON email_challenges(created_at);
    CREATE INDEX IF NOT EXISTS mail_due ON email_challenges(due_at) WHERE payload IS NOT NULL;
    CREATE TRIGGER IF NOT EXISTS clear_email_payload
    AFTER UPDATE OF consumed_at, invalidated_at ON email_challenges
    WHEN NEW.consumed_at IS NOT NULL OR NEW.invalidated_at IS NOT NULL
    BEGIN
      UPDATE email_challenges SET payload=NULL,
        delivery=CASE WHEN delivery IN ('sending','pending') THEN 'cancelled' ELSE delivery END WHERE id=NEW.id;
    END;
    CREATE TABLE IF NOT EXISTS player_profiles (
      player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
      public_id TEXT UNIQUE,
      bio TEXT NOT NULL DEFAULT '',
      avatar BLOB,
      revision TEXT NOT NULL
    ) WITHOUT ROWID;

    CREATE TABLE IF NOT EXISTS player_status (
      player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
      last_seen INTEGER,
      disabled INTEGER NOT NULL DEFAULT 0 CHECK (disabled IN (0,1)),
      reason TEXT NOT NULL DEFAULT '',
      revision TEXT NOT NULL DEFAULT ''
    ) WITHOUT ROWID;

    CREATE TABLE IF NOT EXISTS player_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('feedback','achievement','rank')),
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      slug TEXT REFERENCES games(slug) ON DELETE SET NULL,
      source TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      read_at INTEGER,
      UNIQUE(player_id,kind,source)
    );
    CREATE INDEX IF NOT EXISTS inbox_by_owner ON player_messages(player_id,id DESC);
    CREATE INDEX IF NOT EXISTS inbox_unread ON player_messages(player_id,id) WHERE read_at IS NULL;

    CREATE TABLE IF NOT EXISTS site_settings (
      id INTEGER PRIMARY KEY CHECK(id=1),
      beta INTEGER NOT NULL CHECK(beta IN (0,1)),
      revision TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS site_posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL CHECK(kind IN ('notice','release')),
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      version TEXT NOT NULL DEFAULT '',
      published_at INTEGER,
      updated_at INTEGER NOT NULL,
      revision TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS posts_by_publish ON site_posts(published_at DESC,id DESC);

    CREATE TABLE IF NOT EXISTS game_saves (
      player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      slug TEXT NOT NULL REFERENCES games(slug) ON DELETE CASCADE,
      revision INTEGER NOT NULL CHECK (revision>0),
      updated_at INTEGER NOT NULL,
      payload TEXT NOT NULL CHECK(length(CAST(payload AS BLOB))<=49152),
      growth TEXT NOT NULL,
      PRIMARY KEY (player_id,slug)
    ) WITHOUT ROWID;

    CREATE TABLE IF NOT EXISTS player_favorites (
      player_id TEXT NOT NULL REFERENCES players (id) ON DELETE CASCADE,
      slug TEXT NOT NULL REFERENCES games (slug),
      saved_at INTEGER NOT NULL,
      PRIMARY KEY (player_id, slug)
    ) WITHOUT ROWID;

    CREATE TABLE IF NOT EXISTS game_likes (
      player_id TEXT NOT NULL REFERENCES players (id) ON DELETE CASCADE,
      slug TEXT NOT NULL REFERENCES games (slug) ON DELETE CASCADE,
      liked_at INTEGER NOT NULL,
      PRIMARY KEY (player_id, slug)
    ) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS likes_by_game ON game_likes (slug);

    CREATE TABLE IF NOT EXISTS game_reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      player_id TEXT NOT NULL REFERENCES players (id) ON DELETE CASCADE,
      slug TEXT NOT NULL REFERENCES games (slug) ON DELETE CASCADE,
      stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
      content TEXT NOT NULL CHECK (length(content) <= 300),
      updated_at INTEGER NOT NULL,
      revision TEXT NOT NULL,
      hidden INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0, 1)),
      UNIQUE(player_id, slug)
    );
    CREATE INDEX IF NOT EXISTS reviews_by_game ON game_reviews (slug, hidden, updated_at DESC, id DESC);
    CREATE INDEX IF NOT EXISTS reviews_by_time ON game_reviews (updated_at DESC, id DESC);

    CREATE TABLE IF NOT EXISTS game_feedback (
      id INTEGER PRIMARY KEY,
      version_id TEXT NOT NULL REFERENCES game_versions (id),
      player_id TEXT REFERENCES players (id) ON DELETE SET NULL,
      kind TEXT NOT NULL CHECK (kind IN ('bug', 'suggestion')),
      content TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'working', 'resolved')),
      reply TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS feedback_author ON game_feedback (player_id, id DESC);
    CREATE INDEX IF NOT EXISTS feedback_queue ON game_feedback (status, id DESC);

    CREATE TABLE IF NOT EXISTS recent_games (
      player_id TEXT NOT NULL REFERENCES players (id) ON DELETE CASCADE,
      slug TEXT NOT NULL REFERENCES games (slug),
      last_play INTEGER NOT NULL,
      PRIMARY KEY (player_id, slug)
    ) WITHOUT ROWID;

    CREATE TABLE IF NOT EXISTS daily_games (
      day INTEGER PRIMARY KEY,
      slug TEXT NOT NULL REFERENCES games (slug),
      ruleset TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ranked_rounds (
      token_hash TEXT PRIMARY KEY NOT NULL,
      version_id TEXT NOT NULL REFERENCES ranked_game_versions (version_id),
      player_id TEXT REFERENCES players (id),
      expires_at INTEGER NOT NULL
    );

    ${rankedScoresTable}

    CREATE INDEX IF NOT EXISTS ranked_round_expiry ON ranked_rounds (expires_at);

    CREATE TABLE IF NOT EXISTS rate_limit_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      action TEXT NOT NULL,
      subject_hash TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS rate_limit_subject ON rate_limit_events (action, subject_hash, expires_at);
    CREATE INDEX IF NOT EXISTS rate_limit_expiry ON rate_limit_events (expires_at);

    CREATE TABLE IF NOT EXISTS play_visits (
      visit_hash TEXT PRIMARY KEY,
      version_id TEXT NOT NULL REFERENCES game_versions (id) ON DELETE CASCADE,
      opened_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      seq INTEGER NOT NULL,
      state TEXT NOT NULL CHECK (state IN ('loading','ready','plain','failed')),
      load_ms INTEGER NOT NULL,
      visible_ms INTEGER NOT NULL,
      playing_ms INTEGER NOT NULL,
      starts INTEGER NOT NULL,
      finishes INTEGER NOT NULL,
      closed INTEGER NOT NULL
    ) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS visits_by_time ON play_visits (opened_at, version_id);
    CREATE TABLE IF NOT EXISTS player_registrations (
      player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL
    ) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS registrations_by_time ON player_registrations(created_at);
    CREATE TABLE IF NOT EXISTS round_strikes (
      round_hash TEXT PRIMARY KEY REFERENCES ranked_rounds(token_hash) ON DELETE CASCADE,
      failures INTEGER NOT NULL
    ) WITHOUT ROWID;

    CREATE TABLE IF NOT EXISTS score_rejections (
      minute INTEGER NOT NULL,
      player_id TEXT NOT NULL,
      game_slug TEXT NOT NULL,
      reason TEXT NOT NULL,
      occurrences INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (minute, player_id, game_slug, reason)
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS rejection_reviews (
      minute INTEGER NOT NULL, player_id TEXT NOT NULL, game_slug TEXT NOT NULL, reason TEXT NOT NULL,
      reviewed_count INTEGER NOT NULL, reviewed_at INTEGER NOT NULL, note TEXT NOT NULL,
      PRIMARY KEY (minute, player_id, game_slug, reason),
      FOREIGN KEY (minute, player_id, game_slug, reason)
        REFERENCES score_rejections (minute, player_id, game_slug, reason) ON DELETE CASCADE
    ) WITHOUT ROWID;
  `);
  allowZeroScores(db);
  // Create the foreign key after the legacy score table has been renamed and replaced.
  db.exec(`
    CREATE TABLE IF NOT EXISTS daily_completions (
      player_id TEXT NOT NULL REFERENCES players (id),
      day INTEGER NOT NULL,
      slug TEXT NOT NULL REFERENCES games (slug),
      round_hash TEXT UNIQUE NOT NULL REFERENCES ranked_scores (round_hash),
      PRIMARY KEY (player_id, day)
    ) WITHOUT ROWID;
  `);
  db.exec('CREATE INDEX IF NOT EXISTS player_scores ON ranked_scores (player_id, accepted_at DESC)');
  db.exec('CREATE INDEX IF NOT EXISTS ranked_score_time ON ranked_scores (accepted_at)');
  // Keep the accepted round immutable. Corrections must never release a spent ticket.
  db.exec(`
    CREATE TABLE IF NOT EXISTS score_decisions (
      round_hash TEXT PRIMARY KEY REFERENCES ranked_scores(round_hash),
      withdrawn INTEGER NOT NULL CHECK(withdrawn IN (0,1)),
      revision TEXT NOT NULL
    ) WITHOUT ROWID;
    CREATE VIEW IF NOT EXISTS valid_scores AS
      SELECT s.* FROM ranked_scores s LEFT JOIN score_decisions d ON d.round_hash=s.round_hash
      WHERE coalesce(d.withdrawn,0)=0;

    CREATE VIEW IF NOT EXISTS valid_completions AS
      SELECT c.* FROM daily_completions c
      LEFT JOIN score_decisions d ON d.round_hash=c.round_hash
      WHERE coalesce(d.withdrawn,0)=0 OR EXISTS (
        SELECT 1 FROM valid_scores s
        JOIN ranked_rounds r ON r.token_hash=s.round_hash
        JOIN game_versions v ON v.id=r.version_id
        JOIN ranked_rounds first_round ON first_round.token_hash=c.round_hash
        JOIN game_versions original ON original.id=first_round.version_id
        WHERE s.player_id=c.player_id AND v.slug=c.slug AND v.ruleset=original.ruleset
          AND s.accepted_at >= c.day*86400000-28800000 AND s.accepted_at < (c.day+1)*86400000-28800000
      );

    CREATE TABLE IF NOT EXISTS player_restrictions (
      player_id TEXT NOT NULL REFERENCES players(id),
      kind TEXT NOT NULL CHECK(kind IN ('mute','scores')),
      until_at INTEGER NOT NULL,
      revision TEXT NOT NULL,
      PRIMARY KEY(player_id,kind)
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS player_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reporter TEXT NOT NULL REFERENCES players(id),
      target TEXT NOT NULL REFERENCES players(id) CHECK(reporter!=target),
      kind TEXT NOT NULL CHECK(kind IN ('score','profile','player','review')),
      resource TEXT NOT NULL, revision TEXT NOT NULL,
      slug TEXT REFERENCES games(slug), snapshot TEXT NOT NULL,
      reason TEXT NOT NULL, created_at INTEGER NOT NULL,
      outcome TEXT, resolved_at INTEGER
    );
    CREATE UNIQUE INDEX IF NOT EXISTS open_report ON player_reports(reporter,kind,resource)
      WHERE resolved_at IS NULL;
    CREATE INDEX IF NOT EXISTS reports_by_status ON player_reports(resolved_at,id DESC);
    CREATE TABLE IF NOT EXISTS moderation_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_id INTEGER NOT NULL REFERENCES admin(id),
      player_id TEXT NOT NULL REFERENCES players(id),
      action TEXT NOT NULL, resource TEXT NOT NULL, summary TEXT NOT NULL,
      reason TEXT NOT NULL, created_at INTEGER NOT NULL, until_at INTEGER,
      report_id INTEGER UNIQUE REFERENCES player_reports(id)
    );
    CREATE INDEX IF NOT EXISTS actions_by_player ON moderation_log(player_id,id DESC);
  `);
  createPlayHistory(db);
  db.exec(`
    CREATE TABLE IF NOT EXISTS editorial_shelves (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('topic','collection')),
      palette TEXT NOT NULL, members TEXT NOT NULL CHECK(json_valid(members)),
      position INTEGER NOT NULL, visible INTEGER NOT NULL CHECK(visible IN (0,1)), revision TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS weekly_events (
      starts_at INTEGER PRIMARY KEY,
      slug TEXT NOT NULL REFERENCES games(slug), ruleset TEXT NOT NULL, revision TEXT NOT NULL
    );
  `);
  // Starter shelves refer to public game slugs only. No games are installed or published here.
  if (!db.prepare('SELECT 1 FROM editorial_shelves LIMIT 1').get()) {
    db.exec(`
      INSERT OR IGNORE INTO editorial_shelves VALUES
      ('break','摸鱼神器','轻点几下，在忙碌间隙松口气。','topic','mint',
        '["orchard-pairs","metronome","firefly","honey-hive","cloud-stack","echo-isles"]',1,1,'start'),
      ('puzzles','烧脑挑战','从灯花到冰川，用更少的步骤解开谜题。','topic','iris',
        '["lantern-lane","ice-post","dot-gardener","tide-beacon","prism-dock","garden-flow","paper-bridge"]',2,1,'start'),
      ('minute','一分钟小游戏','接快递、救海豚，在倒计时结束前刷新纪录。','topic','sun',
        '["bend-courier","reef-rescue","sail-code","firefly"]',3,1,'start');
    `);
  }
  db.exec('CREATE INDEX IF NOT EXISTS plays_by_player ON game_play_hours (player_id, game_slug, hour DESC)');
  connection = db;
  return db;
}
