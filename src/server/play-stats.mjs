const dayMillis = 86_400_000;
const offset = 8 * 3_600_000;

export function beijingDay(now) {
  return Math.floor((now + offset) / dayMillis);
}

export function dayStart(day) {
  return day * dayMillis - offset;
}

/** @param {import('node:sqlite').DatabaseSync} db @param {number} now */
export function popularGames(db, now) {
  const rows = db.prepare(`
    SELECT h.game_slug AS slug, sum(h.plays) AS plays,
      rank() OVER (ORDER BY sum(h.plays) DESC) AS position
    FROM game_play_hours h JOIN games g ON g.slug=h.game_slug
    LEFT JOIN game_operations o ON o.slug=g.slug
    WHERE g.current_version IS NOT NULL AND coalesce(o.hidden,0)=0 AND h.hour BETWEEN ? AND ?
    GROUP BY h.game_slug ORDER BY plays DESC, slug
  `).all(dayStart(beijingDay(now) - 6), now);
  return rows.map(row => ({ slug: String(row.slug), plays: Number(row.plays), position: Number(row.position) }));
}

/** @param {import('node:sqlite').DatabaseSync} db @param {string} player */
export function recentGames(db, player) {
  // Before exact timestamps were recorded, hourly play totals are the best available approximation.
  return db.prepare(`
    WITH history (slug, at) AS (
      SELECT slug, last_play FROM recent_games WHERE player_id = ?
      UNION ALL SELECT game_slug, max(hour) FROM game_play_hours WHERE player_id = ? GROUP BY game_slug
      UNION ALL SELECT v.slug, max(s.accepted_at) FROM ranked_scores s
        JOIN ranked_rounds r ON r.token_hash = s.round_hash JOIN game_versions v ON v.id = r.version_id
        WHERE s.player_id = ? AND r.player_id IS NULL GROUP BY v.slug
    )
    SELECT h.slug FROM history h JOIN games g ON g.slug = h.slug
    LEFT JOIN game_operations o ON o.slug = h.slug
    WHERE g.current_version IS NOT NULL AND coalesce(o.hidden,0)=0
    GROUP BY h.slug ORDER BY max(h.at) DESC, h.slug LIMIT 8
  `).all(player, player, player).map(row => String(row.slug));
}

/** @param {import('node:sqlite').DatabaseSync} db @param {string} player */
export function playStats(db, player) {
  // A guest round belongs to the account that submitted it. Do not count signed-in starts twice.
  const row = db.prepare(`
    WITH accepted AS (
      SELECT v.slug, r.player_id AS started_by FROM valid_scores s
      JOIN ranked_rounds r ON r.token_hash=s.round_hash JOIN game_versions v ON v.id=r.version_id
      WHERE s.player_id = $player
    ), plays AS (
      SELECT game_slug AS slug, plays AS n FROM game_play_hours WHERE player_id = $player
      UNION ALL SELECT slug, 1 FROM accepted WHERE started_by IS NULL
    )
    SELECT coalesce(sum(n),0) AS plays, count(DISTINCT slug) AS games,
      (SELECT count(*) FROM accepted) AS scores,
      (SELECT count(DISTINCT slug) FROM accepted) AS boards,
      (SELECT count(*) FROM valid_completions WHERE player_id = $player) AS days
    FROM plays
  `).get({ $player: player });
  return { plays: Number(row.plays), games: Number(row.games), scores: Number(row.scores),
    boards: Number(row.boards), days: Number(row.days) };
}
