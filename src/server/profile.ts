import { database } from './database.mjs';
import { milestones } from './discovery';
import { currentVersions } from './catalog';
import { feedbackPage } from './feedback';
import { myRatings } from './ratings';
import { FormError } from './forms';
import { leaderboard } from './leaderboards';
import type { Player } from './players';
import { rankingBoardFor } from './ranked-games';

interface SavedGame { slug: string; title: string; category: string }

export function favorites(player?: Player) {
  const games = player ? database().prepare(`
    SELECT g.slug, v.title, v.category FROM player_favorites f
    JOIN games g ON f.slug = g.slug JOIN game_versions v ON g.current_version = v.id
    LEFT JOIN game_operations o ON g.slug = o.slug
    WHERE f.player_id = ? AND coalesce(o.hidden, 0) = 0 ORDER BY f.saved_at DESC, f.slug
  `).all(player.id) as unknown as SavedGame[] : [];
  return { player: player ? { nickname: player.nickname } : null, games };
}

export function updateFavorites(body: Record<string, unknown>, player: Player) {
  if (body.nickname !== player.nickname) throw new FormError('账号已切换，请刷新后重试。', 409);
  if (typeof body.remove === 'string') {
    database().prepare('DELETE FROM player_favorites WHERE player_id = ? AND slug = ?').run(player.id, body.remove);
  } else {
    if (!Array.isArray(body.add) || body.add.length > 100 || body.add.some(s => typeof s !== 'string' || s.length > 48)) {
      throw new FormError('收藏内容无效。');
    }
    // A single statement merges a guest list without overwriting saves on other devices.
    database().prepare(`
      INSERT OR IGNORE INTO player_favorites (player_id, slug, saved_at)
      SELECT ?, g.slug, ? FROM games g
      WHERE g.current_version IS NOT NULL AND g.slug IN (SELECT value FROM json_each(?))
    `).run(player.id, Date.now(), JSON.stringify(body.add));
  }
  return favorites(player);
}

interface Attempt {
  title: string;
  slug: string;
  score: number;
  unit: string;
  ruleset: string;
  at: number;
  hidden: number;
  casual: number;
}

export function playerCenter(player: Player, page: number, feedback: number) {
  const db = database();
  const counts = db.prepare(`
    SELECT v.slug, count(*) AS n FROM valid_scores s JOIN ranked_rounds r ON s.round_hash = r.token_hash
    JOIN game_versions v ON r.version_id = v.id WHERE s.player_id = ? GROUP BY v.slug
  `).all(player.id);
  const total = counts.reduce((sum, row) => sum + Number(row.n), 0);
  const pages = Math.max(1, Math.ceil(total / 10));
  page = Number.isSafeInteger(page) ? Math.min(pages, Math.max(1, page)) : 1;
  const items = db.prepare(`
    SELECT v.title, v.slug, v.score_unit AS unit, v.ruleset, s.score, s.accepted_at AS at,
      coalesce(json_extract(b.definition,'$.kind')='casual',0) AS casual, coalesce(o.hidden, 0) AS hidden
    FROM valid_scores s JOIN ranked_rounds r ON r.token_hash = s.round_hash
    JOIN game_versions v ON v.id = r.version_id LEFT JOIN board_definitions b ON b.version_id=v.id LEFT JOIN game_operations o ON o.slug = v.slug
    WHERE s.player_id = ? ORDER BY s.accepted_at DESC, s.round_hash LIMIT 10 OFFSET ?
  `).all(player.id, (page - 1) * 10) as unknown as Attempt[];

  const ranks = personalRanks(player,counts);
  return {
    nickname: player.nickname, ranks, milestones: milestones(player.id), history: { items, page, total, pages },
    feedback: feedbackPage({ player }, feedback), ratings: myRatings(player),
  };
}

export function personalRanks(player:Player, counts=database().prepare(`
  SELECT DISTINCT v.slug FROM valid_scores s JOIN ranked_rounds r ON s.round_hash=r.token_hash
  JOIN game_versions v ON v.id=r.version_id WHERE s.player_id=?
`).all(player.id)) {
  // Use exactly the public ranking's ruleset, tie handling and Beijing week boundary.
  const played = new Set(counts.map(row => row.slug));
  return currentVersions().flatMap(v => {
    if (!played.has(v.slug) || v.hidden || !v.ranked_version || !rankingBoardFor(v)) return [];
    const board = leaderboard(v.slug, player);
    return board.overall.best ? [{
      slug: v.slug, title: v.title, casual: rankingBoardFor(v)?.kind==='casual', unit: v.score_unit, ruleset: v.ruleset,
      overall: board.overall.best, week: board.week.best,
    }] : [];
  });
}
