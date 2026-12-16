import { createHash } from 'node:crypto';
import { beijingDay } from './play-stats.mjs';

export const quickExitMs = 10_000;
export const idleTimeoutMs = 90_000;
const day = 86_400_000;
const number = (value, max) => Number.isSafeInteger(value) && value >= 0 && value <= max;

// Each iframe has a new random secret. Only its hash is stored. Snapshots may race on unload.
// Reports measure UX only. They never increment official starts, award badges or change scores.
export function saveVisit(db, body, now = Date.now()) {
  const { id, version, seq, state, load, visible, playing, starts, finishes, closed } = body;
  if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id) ||
      typeof version !== 'string' || !/^[a-f0-9-]{36}$/.test(version) ||
      !number(seq, 100000) || !seq || typeof closed !== 'boolean' ||
      !['loading','ready','plain','failed'].includes(state) ||
      !number(load, 120000) || !number(visible, day) || !number(playing, visible) ||
      !number(starts, 10000) || !number(finishes, starts) ||
      ((state === 'loading' || state === 'failed') && (visible || playing || starts)) ||
      (state === 'ready' && !starts && playing) || (state === 'plain' && starts)) return false;
  const hash = createHash('sha256').update(id).digest('hex');
  const previous = db.prepare('SELECT version_id,seq,state,closed,opened_at FROM play_visits WHERE visit_hash=?').get(hash);
  if (!previous) {
    if (!db.prepare(`SELECT 1 FROM games g LEFT JOIN game_operations o ON o.slug=g.slug
        WHERE g.current_version=? AND coalesce(o.hidden,0)=0`).get(version)) return false;
    // Indexed retention sweep on new opens only.
    db.prepare('DELETE FROM play_visits WHERE opened_at < ?').run(now - 31 * day);
  } else {
    if (previous.version_id !== version) return false;
    if (previous.seq >= seq || previous.closed || previous.state === 'failed') return true;
    // An unranked page can introduce itself via the SDK after its HTML load.
    if (previous.state !== 'loading' && state !== previous.state &&
        !(previous.state === 'plain' && state === 'ready')) return false;
  }
  // Avoid assigning hours to a new report. Allow a small delay for the opening request.
  const budget = Math.max(0, now - (previous?.opened_at ?? now)) + 3000;
  db.prepare(`
    INSERT INTO play_visits VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (visit_hash) DO UPDATE SET
      updated_at=excluded.updated_at, seq=excluded.seq, state=excluded.state, load_ms=excluded.load_ms,
      visible_ms=max(visible_ms,excluded.visible_ms), playing_ms=max(playing_ms,excluded.playing_ms),
      starts=max(starts,excluded.starts), finishes=max(finishes,excluded.finishes), closed=excluded.closed
    WHERE play_visits.seq < excluded.seq AND play_visits.closed=0
      AND play_visits.version_id=excluded.version_id AND play_visits.state!='failed'
  `).run(hash,version,now,now,seq,state,load,Math.min(visible,budget),Math.min(playing,budget),
    starts,finishes,Number(closed || state === 'failed'));
  return true;
}

export function visitStats(db, from, now) {
  const rows = db.prepare(`
    WITH samples AS (
      SELECT v.slug, p.*,
        state IN ('ready','plain') AS loaded, (closed OR updated_at <= $stale) AS ended
      FROM play_visits p JOIN game_versions v ON v.id=p.version_id
      WHERE opened_at BETWEEN $from AND $now
    ), loads AS (
      SELECT slug, load_ms, row_number() OVER (PARTITION BY slug ORDER BY load_ms) AS pos,
        count(*) OVER (PARTITION BY slug) AS n FROM samples WHERE loaded
    ), tail AS (
      SELECT slug, min(load_ms) AS p95 FROM loads WHERE pos*100 >= n*95 GROUP BY slug
    )
    SELECT s.slug, count(*) AS opens, sum(loaded) AS ready,
      sum(state='failed') AS failed, sum(state='loading' AND ended) AS abandoned,
      sum(ended AND loaded) AS exits,
      sum(ended AND loaded AND visible_ms<$quick AND finishes=0) AS quick,
      sum(ended AND starts>0 AND visible_ms<$quick AND finishes=0) AS quickStarted,
      sum(ended AND state='ready' AND starts=0) AS noStart,
      sum(playing_ms) AS duration, sum(starts>0 OR state='plain') AS played,
      sum(starts) AS starts, sum(finishes) AS finishes,
      sum(state='plain') AS plain, sum(state='ready' AND starts>finishes AND ended) AS unfinished,
      coalesce(round(avg(load_ms) FILTER (WHERE loaded)),0) AS avgLoad,
      coalesce(max(tail.p95),0) AS p95
    FROM samples s LEFT JOIN tail ON s.slug=tail.slug GROUP BY s.slug
  `).all({$from:from,$now:now,$stale:now-idleTimeoutMs,$quick:quickExitMs});
  const games = rows.map(row => ({
    ...row, slug:String(row.slug), opens:Number(row.opens), ready:Number(row.ready),
    failed:Number(row.failed), abandoned:Number(row.abandoned), exits:Number(row.exits),
    quick:Number(row.quick), quickStarted:Number(row.quickStarted), noStart:Number(row.noStart), duration:Number(row.duration),
    played:Number(row.played), starts:Number(row.starts), finishes:Number(row.finishes),
    plain:Number(row.plain), unfinished:Number(row.unfinished), avgLoad:Number(row.avgLoad), p95:Number(row.p95),
  }));
  // Use account activity from authoritative starts and accepted guest rounds. No device IDs.
  const audience = db.prepare(`
    WITH events (at, player) AS (
      SELECT hour, player_id FROM game_play_hours WHERE player_id!='' AND hour BETWEEN $from AND $now
      UNION ALL
      SELECT accepted_at, player_id FROM ranked_scores WHERE accepted_at BETWEEN $from AND $now
    ), activity AS (
      SELECT DISTINCT player, CAST((at + 28800000)/86400000 AS INTEGER) AS day FROM events
    ), players_by_day AS (
      SELECT player, count(*) AS days FROM activity GROUP BY player
    ), ranked AS (
      SELECT player_id, CAST((min(accepted_at)+28800000)/86400000 AS INTEGER) AS first_day
      FROM ranked_scores WHERE accepted_at BETWEEN $from AND $now GROUP BY player_id
    ), challenges AS (
      SELECT player_id, min(day) AS first_day FROM daily_completions
      WHERE day BETWEEN $startDay AND $today GROUP BY player_id
    ), milestones(kind,player,day) AS (
      SELECT 'challenge', player_id, first_day FROM challenges
      UNION ALL
      SELECT 'badge', player_id, first_day FROM ranked r WHERE NOT EXISTS
        (SELECT 1 FROM ranked_scores s WHERE s.player_id=r.player_id AND s.accepted_at<$from)
    ), next_day AS (
      SELECT m.kind, a.player IS NOT NULL AS played FROM milestones m
      LEFT JOIN activity a ON a.player=m.player AND a.day=m.day+1
      WHERE m.day+1 < $today
    )
    SELECT count(*) AS active, count(*) FILTER (WHERE days >= 2) AS returning_count,
      (SELECT count(*) FROM ranked) AS competitors,
      (SELECT count(*) FROM player_registrations WHERE created_at BETWEEN $from AND $now) AS registered,
      (SELECT count(*) FROM ranked r JOIN player_registrations p ON r.player_id=p.player_id
       WHERE p.created_at BETWEEN $from AND $now) AS newRanked,
      (SELECT count(*) FROM challenges) AS challengers,
      (SELECT count(*) FROM next_day WHERE kind='challenge') AS challengeSample,
      (SELECT count(*) FROM next_day WHERE kind='challenge' AND played) AS challengeReturn,
      (SELECT count(*) FROM next_day WHERE kind='badge') AS badgeSample,
      (SELECT count(*) FROM next_day WHERE kind='badge' AND played) AS badgeReturn
    FROM players_by_day
  `).get({$from:from,$now:now,$startDay:beijingDay(from),$today:beijingDay(now)});
  return { games, quickSeconds:quickExitMs/1000, active:Number(audience.active),
    returning:Number(audience.returning_count), competitors:Number(audience.competitors),
    challengeSample:Number(audience.challengeSample), challengeReturn:Number(audience.challengeReturn),
    badgeSample:Number(audience.badgeSample), badgeReturn:Number(audience.badgeReturn),
    registered:Number(audience.registered), newRanked:Number(audience.newRanked), challengers:Number(audience.challengers) };
}
