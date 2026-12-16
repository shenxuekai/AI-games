import { hourMillis } from './config.mjs';
import { database } from './database.mjs';
import { visitStats } from './visit-stats.mjs';

const day = 24 * hourMillis;
const beijingOffset = 8 * hourMillis;
const pageSize = 5;

export type Period = 1 | 7 | 30;
export interface Metrics {
  plays: number;
  active: number;
  scores: number;
  rejections: number;
}

interface Summary extends Metrics {
  guests: number;
  groups: number;
}

interface RejectionRow {
  playerId: string;
  gameSlug: string;
  reviewed: number;
  note: string | null;
  minute: number;
  nickname: string | null;
  title: string | null;
  reason: string;
  occurrences: number;
}

const empty = { plays: 0, active: 0, scores: 0, rejections: 0, guests: 0, groups: 0 };

// Count distinct accounts separately for the whole interval, each game and each time
// bucket. Players can start as guests, sign in to submit, and play multiple games.
const aggregate = `
  coalesce(sum(plays), 0) AS plays,
  coalesce(sum(CASE WHEN player IS NULL THEN plays ELSE 0 END), 0) AS guests,
  count(DISTINCT player) AS active,
  coalesce(sum(scores), 0) AS scores,
  coalesce(sum(rejections), 0) AS rejections,
  count(*) FILTER (WHERE rejections > 0) AS groups
`;

const summaryQuery = `
  WITH activity (at, slug, player, plays, scores, rejections) AS (
    SELECT hour, game_slug, nullif(player_id, ''), plays, 0, 0
    FROM game_play_hours WHERE hour >= $from AND hour <= $now
    UNION ALL
    SELECT s.accepted_at, v.slug, s.player_id, 0, 1, 0 FROM ranked_scores s
    JOIN ranked_rounds r ON r.token_hash = s.round_hash
    JOIN game_versions v ON v.id = r.version_id
    WHERE s.accepted_at >= $from AND s.accepted_at <= $now
    UNION ALL
    SELECT minute, game_slug, NULL, 0, 0, occurrences FROM score_rejections
    WHERE minute >= $from AND minute <= $now
  )
  SELECT NULL AS slug, NULL AS bucket, ${aggregate} FROM activity
  UNION ALL
  SELECT slug, NULL, ${aggregate} FROM activity GROUP BY slug
  UNION ALL
  SELECT NULL, CAST((at - $from) / $step AS INTEGER) AS bucket, ${aggregate} FROM activity GROUP BY bucket
`;

export function dashboardStats(days: Period, requestedPage: number, now = Date.now()) {
  const today = Math.floor((now + beijingOffset) / day) * day - beijingOffset;
  const from = today - (days - 1) * day;
  const step = days === 1 ? hourMillis : day;
  const db = database();
  const rows = db.prepare(summaryQuery).all({ $from: from, $now: now, $step: step }) as unknown as
    (Summary & { slug: string | null; bucket: number | null })[];
  const byGame = new Map<string, Summary>();
  const trend = Array.from({ length: Math.floor((now - from) / step) + 1 }, (_, index) =>
    ({ at: from + index * step, ...empty }));
  let totals: Summary = empty;
  for (const { slug, bucket, ...values } of rows) {
    if (slug !== null) byGame.set(slug, values);
    else if (bucket !== null) Object.assign(trend[bucket], values);
    else totals = values;
  }

  const published = db.prepare(`
    SELECT g.slug, v.title, coalesce(o.hidden, 0) AS hidden, '/api/covers/' || g.slug || '?v=' || c.digest AS coverUrl
    FROM games g JOIN game_versions v ON v.id = g.current_version
    LEFT JOIN game_covers c ON c.slug = g.slug
    LEFT JOIN game_operations o ON o.slug = g.slug
    ORDER BY v.published_at DESC
  `).all() as { slug: string; title: string; hidden: number; coverUrl: string | null }[];
  const games = published.map(game => ({ ...game, ...(byGame.get(game.slug) ?? empty) }));
  games.sort((a, b) => b.plays - a.plays || b.scores - a.scores);

  const pages = Math.max(1, Math.ceil(totals.groups / pageSize));
  const page = Number.isSafeInteger(requestedPage) ? Math.min(pages, Math.max(1, requestedPage)) : 1;
  const records = db.prepare(`
    SELECT r.minute, p.nickname, v.title, r.reason, r.occurrences, r.player_id AS playerId,
      r.game_slug AS gameSlug, coalesce(a.reviewed_count=r.occurrences,0) AS reviewed, a.note
    FROM score_rejections r
    LEFT JOIN rejection_reviews a USING(minute,player_id,game_slug,reason)
    LEFT JOIN players p ON p.id = r.player_id
    LEFT JOIN games g ON g.slug = r.game_slug
    LEFT JOIN game_versions v ON v.id = g.current_version
    WHERE r.minute >= ? AND r.minute <= ?
    ORDER BY r.minute DESC, r.player_id DESC, r.game_slug DESC, r.reason DESC
    LIMIT ? OFFSET ?
  `).all(from, now, pageSize, (page - 1) * pageSize) as unknown as RejectionRow[];

  const visits = visitStats(db, from, now);
  return { days, from, now, totals, trend, games, visits, unassigned: byGame.get('')?.rejections ?? 0, records, page, pages };
}

export type Dashboard = ReturnType<typeof dashboardStats>;
