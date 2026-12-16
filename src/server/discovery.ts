import { currentVersions, type GameVersion } from './catalog';
import { database } from './database.mjs';
import { rankingBoardFor } from './ranked-games';
import type { Player } from './players';
import { beijingDay, dayStart, popularGames, playStats, recentGames } from './play-stats.mjs';

export function rememberPlay(player: string, slug: string, now: number) {
  database().prepare(`
    INSERT INTO recent_games (player_id, slug, last_play) VALUES (?, ?, ?)
    ON CONFLICT (player_id, slug) DO UPDATE SET last_play = max(last_play, excluded.last_play)
  `).run(player, slug, now);
}

// Once chosen, adding a new game during the day must not change the challenge.
function challenge(day: number, games: GameVersion[]) {
  const available = games.filter(g => {
    const board=!g.hidden && g.ranked_version && rankingBoardFor(g);
    return board && board.kind!=='casual';
  })
    .sort((a, b) => a.slug.localeCompare(b.slug, 'en'));
  if (!available.length) return null;
  const db = database();
  const lookup = db.prepare('SELECT slug, ruleset FROM daily_games WHERE day = ?');
  const current = lookup.get(day);
  const existing = available.find(g => g.slug === current?.slug && g.ruleset === current?.ruleset);
  if (existing) return existing.slug;
  const yesterday = lookup.get(day - 1);
  let selected = available[day % available.length];
  if (selected.slug === yesterday?.slug) selected = available[(day + 1) % available.length];
  db.prepare(`
    INSERT INTO daily_games (day, slug, ruleset) VALUES (?, ?, ?)
    ON CONFLICT(day) DO UPDATE SET slug=excluded.slug, ruleset=excluded.ruleset
    WHERE daily_games.slug = ? AND daily_games.ruleset = ?
  `).run(day, selected.slug, selected.ruleset, current?.slug ?? null, current?.ruleset ?? null);
  return String(lookup.get(day)!.slug);
}

// Called in the same transaction as the first verified submission. No client-side claim endpoint.
export function creditChallenge(player: string, slug: string, ruleset: string, hash: string, now: number) {
  const day = beijingDay(now);
  if (challenge(day, currentVersions()) !== slug) return;
  database().prepare(`
    INSERT INTO daily_completions (player_id, day, slug, round_hash)
    SELECT ?, day, slug, ? FROM daily_games WHERE day = ? AND slug = ? AND ruleset = ?
    ON CONFLICT(player_id,day) DO UPDATE SET slug=excluded.slug,round_hash=excluded.round_hash
    WHERE NOT EXISTS (SELECT 1 FROM valid_completions c WHERE c.player_id=excluded.player_id AND c.day=excluded.day)
  `).run(player, hash, day, slug, ruleset);
}

export function discovery(player?: Player, now = Date.now()) {
  const day = beijingDay(now);
  const db = database();
  return {
    day, refreshIn: dayStart(day + 1) - now, slug: challenge(day, currentVersions()),
    player: player?.nickname ?? null,
    completed: !!player && !!db.prepare('SELECT 1 FROM valid_completions WHERE day=? AND player_id=?').get(day, player.id),
    popular: popularGames(db, now),
    recent: player ? recentGames(db, player.id) : [],
  };
}

export function milestones(player: string) {
  return playStats(database(), player);
}
