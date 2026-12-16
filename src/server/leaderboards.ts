import { boardRows,boardSize,reportKey } from './standings';
import { restrictionError } from './conduct';
import { randomBytes } from 'node:crypto';
import type { Leaderboard, RankingPeriod, RoundTicket } from '../shared/ranking';
import { tokenHash } from './auth-crypto';
import { publishedGame, type GameVersion } from './catalog';
import { hourMillis, roundMillis } from './config.mjs';
import { database } from './database.mjs';
import { rememberPlay, creditChallenge, milestones } from './discovery';
import { FormError } from './forms';
import { notifyAchievements, notifyRanking } from './inbox';
import type { Player } from './players';
import { RateLimitError, reserveSlot } from './rate-limits';
import { rankingBoardFor, scoreRankedRound } from './ranked-games';

const dayMillis = 24 * 60 * 60 * 1000;

function periodRankings(game:GameVersion, player:Player|undefined, now:number, week:boolean):RankingPeriod {
  const rows=boardRows(game,now,week,player?.id);
  const entries: RankingPeriod['entries'] = [];
  let best: RankingPeriod['best'] = null;
  for (const row of rows) {
    const entry = { rank: row.rank, score: row.score, nickname: row.nickname, isMine: row.player_id === player?.id,
      reportKey:reportKey(row),
      ...(row.public_id?{publicId:row.public_id}:{}) };
    if (row.position <= boardSize) entries.push(entry);
    if (entry.isMine) best = entry;
  }
  return { entries, best };
}

export function leaderboard(slug: string, player: Player | undefined): Leaderboard {
  const game = publishedGame(slug);
  if (!game?.ranked_version || !rankingBoardFor(game)) throw new FormError('这款游戏暂未开放排行榜。', 404);
  const now = Date.now();
  return {
    week: periodRankings(game, player, now, true),
    overall: periodRankings(game, player, now, false),
    player: player ? { nickname: player.nickname } : null,
    progress: player ? milestones(player.id) : null,
  };
}

function countPlay(slug: string, player: Player | undefined, now: number) {
  const before = player && milestones(player.id);
  database().prepare(`
    INSERT INTO game_play_hours (hour, game_slug, player_id, plays) VALUES (?, ?, ?, 1)
    ON CONFLICT DO UPDATE SET plays = plays + 1
  `).run(Math.floor(now / hourMillis) * hourMillis, slug, player?.id ?? '');
  if (player && before) {
    rememberPlay(player.id, slug, now);
    notifyAchievements(player.id,before,now);
  }
}

export function recordLocalPlay(slug: unknown, player: Player | undefined) {
  const game = typeof slug === 'string' ? publishedGame(slug) : null;
  if (!game || (game.ranked_version && rankingBoardFor(game))) {
    throw new FormError('这款游戏暂不可用，请刷新后重试。', 409);
  }
  const db=database();
  db.exec('BEGIN IMMEDIATE');
  try {
    countPlay(game.slug,player,Date.now());
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function startRankedRound(version: unknown, player: Player | undefined): RoundTicket {
  if (typeof version !== 'string' || !/^[a-f0-9-]{36}$/.test(version)) throw new FormError('游戏版本无效。');
  const db = database();
  const now = Date.now();
  const expiresAt = now + roundMillis;
  const token = randomBytes(32).toString('base64url');
  db.prepare(`
    DELETE FROM ranked_rounds WHERE expires_at <= ?
      AND NOT EXISTS (SELECT 1 FROM ranked_scores s WHERE s.round_hash = ranked_rounds.token_hash)
  `).run(now);
  db.exec('BEGIN IMMEDIATE');
  try {
    const game = db.prepare(`
      SELECT g.slug FROM ranked_game_versions r JOIN games g ON g.current_version = r.version_id
      LEFT JOIN game_operations o ON g.slug = o.slug
      WHERE r.version_id = ? AND coalesce(o.hidden, 0) = 0
    `).get(version);
    if (!game) throw new FormError('这一版本的排行榜暂不可用，刷新后可重试。', 409);
    db.prepare('INSERT INTO ranked_rounds (token_hash, version_id, player_id, expires_at) VALUES (?, ?, ?, ?)')
      .run(tokenHash(token), version, player?.id ?? null, expiresAt);
    countPlay(String(game.slug), player, now);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return { token, expiresAt };
}

type Submission = Record<string, unknown> | FormError;
type Rejection = 'invalid_body' | 'invalid_token' | 'unknown_round' | 'wrong_player'
  | 'expired' | 'rules_changed' | 'invalid_proof' | 'rate_limited' | 'score_mismatch' | 'round_locked';

function checkSubmission(body: Submission, player: Player) {
  const db = database();
  const now = Date.now();
  const token = body instanceof FormError ? null : body.token;
  const hash = typeof token === 'string' && /^[\w-]{43}$/.test(token) ? tokenHash(token) : null;
  const round = db.prepare(`
    SELECT r.player_id AS started_by, r.expires_at, v.slug, v.ruleset, s.player_id AS accepted_by, s.score
    FROM ranked_rounds r JOIN game_versions v ON v.id = r.version_id
    LEFT JOIN ranked_scores s ON s.round_hash = r.token_hash WHERE r.token_hash = ?
  `).get(hash) as {
    started_by: string | null; expires_at: number; slug: string; ruleset: string;
    accepted_by: string | null; score: number | null;
  } | undefined;

  // An accepted round is a read on retry, even after expiry or when all slots are in use.
  if (round?.accepted_by === player.id && round.score !== null) {
    if (db.prepare('SELECT 1 FROM score_decisions WHERE round_hash=? AND withdrawn=1').get(hash)) {
      return new FormError('本局成绩已撤销，无法重复提交。',409);
    }
    return { score: round.score };
  }
  const suspended=restrictionError(player.id,'scores');
  if (suspended) return suspended;

  function reject(reason: Rejection, error: FormError) {
    const minute = Math.floor(now / 60_000) * 60_000;
    db.prepare('DELETE FROM score_rejections WHERE minute < ?').run(minute - 30 * dayMillis);
    db.prepare(`
      INSERT INTO score_rejections (minute, player_id, game_slug, reason) VALUES (?, ?, ?, ?)
      ON CONFLICT DO UPDATE SET occurrences = occurrences + 1
    `).run(minute, player.id, round?.slug ?? '', reason);
    return error;
  }

  const slot = reserveSlot('submit', player.id);
  if (slot instanceof RateLimitError) return reject('rate_limited', slot);
  if (body instanceof FormError) return reject('invalid_body', body);
  if (!hash) return reject('invalid_token', new FormError('对局无效，请重新挑战。'));
  if (!round || (round.started_by && round.started_by !== player.id) || round.accepted_by) {
    return reject(round ? 'wrong_player' : 'unknown_round', new FormError('找不到当前账号可提交的对局，请重新挑战。', 404));
  }
  if (round.expires_at <= now) return reject('expired', new FormError('这局已过期，请重新挑战。', 409));
  const active = publishedGame(round.slug);
  if (!active?.ranked_version || active.ruleset !== round.ruleset) {
    return reject('rules_changed', new FormError('这局所用的赛制已结束，请刷新后重新挑战。', 409));
  }
  if (db.prepare('SELECT 1 FROM round_strikes WHERE round_hash=? AND failures>=3').get(hash)) {
    return reject('round_locked', new FormError('本局核验已失败三次，请重新开局。', 409));
  }
  const score = scoreRankedRound(active, body.proof ?? body.moves, now - (round.expires_at - roundMillis), body.score);
  // Only verified ticket owners can accrue strikes. Network retries and stale rules do not count.
  if (score === null || (body.score !== undefined && body.score !== score)) {
    db.prepare(`INSERT INTO round_strikes VALUES (?, 1)
      ON CONFLICT (round_hash) DO UPDATE SET failures=failures+1`).run(hash);
    if (score===null && active.definition) {
      const rules=rankingBoardFor(active)!;
      return reject('invalid_proof',new FormError(rules.kind==='casual'
        ? '休闲榜仅接受 '+rules.minimum+' 到 '+rules.maximum+' 的整数成绩。'
        : '对局记录不符合模板规则，或成绩超出榜单范围。'));
    }
    return score === null
      ? reject('invalid_proof', new FormError('未能核对这局的成绩，请重新挑战。'))
      : reject('score_mismatch', new FormError('本局成绩与操作记录不一致，请重新挑战。'));
  }
  const before = milestones(player.id);
  db.prepare('DELETE FROM round_strikes WHERE round_hash=?').run(hash);
  db.prepare('INSERT INTO ranked_scores (round_hash, player_id, score, accepted_at) VALUES (?, ?, ?, ?)')
    .run(hash, player.id, score, now);
  if (!round.started_by) rememberPlay(player.id, active.slug, now);
  creditChallenge(player.id, active.slug, active.ruleset, hash, now);
  notifyRanking(active,player.id,hash,score,now);
  notifyAchievements(player.id,before,now);
  return { score };
}

export function submitRankedRound(body: Submission, player: Player) {
  const db = database();
  db.exec('BEGIN IMMEDIATE');
  let result;
  try {
    // Commit the quota and log for expected rejections. Roll back unexpected errors.
    result = checkSubmission(body, player);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  if (result instanceof FormError) throw result;
  return result;
}
