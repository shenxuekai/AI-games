import { createHash } from 'node:crypto';
import { replayCloudStack } from '../../examples/cloud-stack/rules.mjs';
import { replayGardenFlow } from '../../examples/garden-flow/rules.mjs';
import { replayFirefly } from '../../examples/firefly/rules.mjs';
import { replayMetronome } from '../../examples/metronome/rules.mjs';
import { replaySpindle } from '../../examples/spindle/rules.mjs';
import type { RankingBoard } from '../shared/ranking';
import { replayCourier } from './courier-rules';
import { replayGardener } from './gardener-replay';
import { replayTide } from './tide-rules';
import { originals, oldVoyage } from './originals.mjs';
import { season } from './season.mjs';
import { collection } from './collection.mjs';
import { replayBoard } from './board-rules.mjs';

interface RankingFields {
  definition?: string | null;
  slug: string;
  ruleset: string;
  score_unit: string;
  score_order: string;
}

interface RankedGame {
  slug: string;
  board: RankingBoard;
  entry: string;
  scripts?: Readonly<Record<string, string>>;
  exactFiles?: boolean;
  replay(proof: unknown, elapsed: number): number | null;
}

const arcadeDigest = '508f17583627dca2580e70fff4323a18654016119fb18b2a661432d410b14d4a';

const displayDigest = '08c0e0992d256b1402f7bb4d8a31a023f0ae33e2bbe0f9e748b1b6c496c4a14c';

const rankedGames: readonly RankedGame[] = [
  ...collection.map(item => item.ranked as RankedGame),
  oldVoyage as RankedGame,
  ...originals.map(item=>item.ranked as RankedGame),
  ...season.map(item=>item.ranked as RankedGame),
  {
    slug: 'tide-beacon',
    board: { title: '最少步数榜', column: '步数', unit: '步', scoreOrder: 'asc', ruleset: 'v1' },
    entry: 'd4edbf58d643758ddb4bfa1a83ab3956dea3a20aa2657df124317576b29c24ee',
    replay: replayTide,
  },
  {
    slug: 'bend-courier',
    board: { title: '配送件数榜', column: '件数', unit: '件', scoreOrder: 'desc', ruleset: 'v1' },
    entry: '73743396d62acce647ea1e97b95673c4b0d603a96769f6f9bd98ffa60ee5c306',
    scripts: { 'game.js': 'd927015e69ac187a4777dc934d1fabd77b500db4d596fd2c354f4b314fc09e61' },
    replay: replayCourier,
  },
  {
    slug: 'dot-gardener',
    board: { title: '通关用时榜', column: '用时', unit: '秒', scoreOrder: 'asc', ruleset: 'v1' },
    entry: 'cbdc4b78f06b93f9a7618152ed3acb55a74eb858cd83cbc0f71e4704bc183065',
    replay: replayGardener,
  },
  {
    slug: 'firefly',
    board: { title: '萤火积分榜', column: '积分', unit: '分', scoreOrder: 'desc', ruleset: 'v1' },
    entry: '71c33210017dba1e57dab7a8f3afa0a002277a1b595dee44dc535fc075dfbc85',
    scripts: {
      'display.mjs': displayDigest,
      'game.js': '77fd8a21786137e8ea2c6ec4ce58e98700634782a6fa5cf75a82ab1f6c99a8be',
      'rules.mjs': 'd375ab01ea6341d724e039fb0829600641e0b4aee7f702b0f23ba2168df0ad6f',
    },
    replay: replayFirefly,
  },
  {
    slug: 'metronome',
    board: { title: '节拍积分榜', column: '积分', unit: '分', scoreOrder: 'desc', ruleset: 'v1' },
    entry: '1ed17b46214c36b85307a57eb707a7010a08718541c6d088c334758b63c36960',
    scripts: {
      'arcade.mjs': arcadeDigest,
      'display.mjs': displayDigest,
      'game.js': 'd166cb01d15ce05196e5263a0bf8205c2ce6a90d401d0ec2af05771b49e6d5fb',
      'rules.mjs': 'ef9ecd9f7a0b1529de65391f0e2bb0b659a024b23bff9e7e9114d13e7e245ff8',
    },
    replay: replayMetronome,
  },
  {
    slug: 'spindle',
    board: { title: '绕线积分榜', column: '积分', unit: '分', scoreOrder: 'desc', ruleset: 'v1' },
    entry: 'e0972b45b5f9ea2608879c4e361591f68f43217ecafc38fed79db5a5153680d4',
    scripts: {
      'arcade.mjs': arcadeDigest,
      'display.mjs': displayDigest,
      'game.js': '4b54e08e44d50d4e9accc370227ec783262059812e3c80e0e629dbd38cf092d9',
      'rules.mjs': '11cb7834d18e4be67565cc8297a6cc86d1925c464ac0a8ff12b8f3791e636cb1',
    },
    replay: replaySpindle,
  },
  {
    slug: 'cloud-stack',
    board: { title: '云塔高度榜', column: '层数', unit: '层', scoreOrder: 'desc', ruleset: 'v1' },
    entry: 'ca8d73a9c0bc41e1de192a615b4c78aa847ed88b436b9106e3468df528891677',
    scripts: {
      'arcade.mjs': arcadeDigest,
      'game.js': 'dc4d9b5d43c8e366a3b0652fb8376348a6d3674a604255a018d622f5051881b0',
      'rules.mjs': 'd2743f189ade45314ad218733e13e7ad7aaaa3beb765a59dcf7bf110bea1c4ab',
    },
    replay: replayCloudStack,
  },
  {
    slug: 'garden-flow',
    board: { title: '最少旋转榜', column: '次数', unit: '次', scoreOrder: 'asc', ruleset: 'v1' },
    entry: '0f97c19aec536f86b92ecfec752060eb0e6e2bc758b26fea8d089242e6e2acea',
    scripts: {
      'arcade.mjs': arcadeDigest,
      'game.js': 'fddf01b2ee5674cb9a210c68389330640ccbc3e2a0003c585bc44539379aca31',
      'rules.mjs': '0e544dcc795937db529259ce9e078e01a6a70000852c8fee8fafc4e1f79b5064',
    },
    replay: replayGardenFlow,
  },
];

const startRequestMargin = 8_000;

function matchRanking(fields: RankingFields) {
  return rankedGames.find(({ slug, board }) => slug === fields.slug && board.ruleset === fields.ruleset
    && board.unit === fields.score_unit && board.scoreOrder === fields.score_order);
}

export function reservedBoard(slug:string,ruleset:string) {
  return rankedGames.some(g=>g.slug===slug && g.board.ruleset===ruleset);
}

export function rankingBoardFor(fields: RankingFields): RankingBoard | null {
  if (fields.definition) {
    const {kind,title,minimum,maximum}=JSON.parse(fields.definition);
    return {kind,title,minimum,maximum,unit:fields.score_unit,column:fields.score_unit,
      ruleset:fields.ruleset,scoreOrder:fields.score_order==='asc'?'asc':'desc'};
  }
  return matchRanking(fields)?.board ?? null;
}

function codeDigest(bytes: Uint8Array) {
  const content = new TextDecoder().decode(bytes).replace(/\r\n/g, '\n');
  return createHash('sha256').update(content).digest('hex');
}

export function isRankedPackage(
  fields: RankingFields,
  html: Buffer,
  files: ReadonlyMap<string, Buffer>,
) {
  const game = matchRanking(fields);
  if (!game || codeDigest(html) !== game.entry) return false;
  if (game.exactFiles && files.size !== Object.keys(game.scripts ?? {}).length) return false;
  return Object.entries(game.scripts ?? {}).every(([path, digest]) => {
    const file = files.get(path);
    return file !== undefined && codeDigest(file) === digest;
  });
}

export function scoreRankedRound(fields: RankingFields, proof: unknown, elapsed: number, reported?:unknown):number|null {
  if (fields.definition) return replayBoard(JSON.parse(fields.definition),proof,reported);
  const score = matchRanking(fields)?.replay(proof, elapsed + startRequestMargin);
  return typeof score === 'number' && Number.isSafeInteger(score) && score >= 0 ? score : null;
}
