export interface GameSource {
  author: string;
  url: string;
  license: string;
  aiTool: string | null;
}

export interface Game {
  saves?: boolean;
  traits?: { difficulty:string; minutes:number };
  community?: { average: number | null; votes: number; likes: number; label: string };
  versionId: string;
  coverUrl: string | null;
  featured: number | null;
  slug: string;
  title: string;
  category: string;
  inputMode: string;
  description: string;
  instructions: string;
  scoreUnit: string;
  scoreOrder: 'asc' | 'desc';
  ruleset: string;
  assetUrl: string;
  source: GameSource | null;
  rankedVersion: string | null;
  ranking: RankingBoard | null;
}

export const genres = [
  { id: 'puzzle', title: '解谜', description: '观察线索，再走关键一步' },
  { id: 'reaction', title: '反应', description: '掌握节奏，挑战下一次纪录' },
  { id: 'casual', title: '休闲', description: '留几分钟，随手开一局' },
  { id: 'business', title: '经营', description: '看客流、定价格，经营小店' },
  { id: 'strategy', title: '策略', description: '规划每一步，给下一手留空间' },
  { id: 'physics', title: '物理', description: '掌握角度、重力与平衡' },
  { id: 'merge', title: '合成', description: '连锁合成，发现下一种形态' },
] as const;

// Network collection is a view of credited releases, independent of gameplay genre.
export const webCategory = { id: 'web', title: '网络收集', description: '来自网络的作品，附原作者与出处' } as const;
export const categories = [...genres, webCategory] as const;

export function matchesCategory(game: Pick<Game, 'category' | 'source'>, title: string) {
  return title === webCategory.title ? !!game.source : game.category === title;
}

const illustrated = new Set([
  'lantern-lane', 'ice-post', 'orchard-pairs', 'prism-dock', 'moon-math', 'paper-bridge',
  'echo-isles', 'comet-stop', 'reef-rescue', 'pollen-wind', 'sail-code', 'honey-hive',
]);

export function gameArtwork(slug: string, coverUrl?: string | null) {
  if (coverUrl) return coverUrl;
  if (illustrated.has(slug)) return '/art/' + slug + '.svg';
  if (slug === 'tide-beacon') return '/art/tide-daybreak.webp';
  if (slug === 'bend-courier') return '/art/courier-daylight.webp';
  if (slug === 'dot-gardener') return '/art/dot-gardener.png';
  if (slug === 'firefly') return '/art/firefly.png';
  if (slug === 'metronome') return '/art/metronome.png';
  if (slug === 'spindle') return '/art/spindle.png';
  if (slug === 'cloud-stack') return '/art/cloud-stack.png';
  if (slug === 'garden-flow') return '/art/garden-flow.png';
  return null;
}

export function searchGames(games: Game[], query: string) {
  return games.filter((game) =>
    [game.title, game.description, game.category, game.source?.author, game.source && webCategory.title].some((value) =>
      value?.toLowerCase().includes(query.toLowerCase()),
    ),
  );
}

export function firstQuery(value: string | string[] | undefined) {
  return (typeof value === 'string' ? value : value?.[0] ?? '').trim().slice(0, 60);
}
import type { RankingBoard } from '@arcade-ranking';

