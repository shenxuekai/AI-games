import { breakdown } from '../../examples/originals/echo-express/score.mjs';
import { maxProofBytes } from './game-protocol.mjs';
export { maxScoreRequestBytes } from './game-protocol.mjs';

export function displayScore(value:number, unit:string, format?:string) {
  if(format!=='echo')return `${value} ${unit}`.trim();
  const {levels,echoes,seconds}=breakdown(value);
  return `${levels}关 · ${echoes}影 · ${seconds.toFixed(1)}秒`;
}

// Profile, weekly and moderation rows retain the board identity without its presentation data.
export function usesEchoScore(game: {slug: string; ruleset: string}) {
  return game.slug === 'echo-express' && game.ruleset === 'v1';
}
export function resultText(game: {slug: string; ruleset: string; unit: string}, score: number) {
  return displayScore(score, game.unit, usesEchoScore(game) ? 'echo' : undefined);
}

export interface RankingBoard {
  format?: 'echo';
  kind?: 'casual' | 'sequence' | 'path' | 'pairs';
  minimum?: number;
  maximum?: number;
  title: string;
  column: string;
  unit: string;
  scoreOrder: 'asc' | 'desc';
  ruleset: string;
}

export type RankedProof = unknown[] | Record<string, unknown>;

export function isRankedProof(proof: unknown): proof is RankedProof {
  if (!proof || typeof proof !== 'object') return false;
  try {
    const encoded = JSON.stringify(proof);
    return (encoded[0] === '[' || encoded[0] === '{')
      && new TextEncoder().encode(encoded).byteLength <= maxProofBytes;
  } catch {
    return false;
  }
}

export interface RoundTicket {
  token: string;
  expiresAt: number;
}

export interface PlayerProfile {
  nickname: string;
}

export interface RankingEntry {
  reportKey?: string;
  publicId?: string;
  rank: number;
  nickname: string;
  score: number;
  isMine: boolean;
}

export interface RankingPeriod {
  entries: RankingEntry[];
  best: RankingEntry | null;
}

export interface Leaderboard {
  progress: Progress | null;
  week: RankingPeriod;
  overall: RankingPeriod;
  player: PlayerProfile | null;
}

export interface Progress {
  scores: number; games: number; plays: number; boards: number; days: number;
}

export const achievements = [
  { key: 'scores', name: '初次留名', label: '提交成绩', goal: 1 },
  { key: 'games', name: '游戏漫游者', label: '体验不同游戏', goal: 5 },
  { key: 'plays', name: '再来一局', label: '累计游玩', goal: 10 },
  { key: 'boards', name: '多面高手', label: '登上不同榜单', goal: 3 },
  { key: 'days', name: '今日之星', label: '完成每日挑战', goal: 1 },
  { key: 'days', name: '七日星光', label: '累计挑战天数', goal: 7 },
] as const;
