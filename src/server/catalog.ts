import { storeVersion, setPublished } from './version-store.mjs';
import { originals } from './originals.mjs';
import { season } from './season.mjs';
import { collection } from './collection.mjs';
import { database } from './database.mjs';
import { gameOrigin } from './config.mjs';
import { FormError, textField } from './forms';
import { readGamePackage } from './game-package';
import { isRankedPackage, rankingBoardFor, reservedBoard } from './ranked-games';
import { definitionFor } from './board-rules.mjs';

export const categories = ['解谜', '反应', '休闲', '经营', '策略', '物理', '合成'];
export const inputModes = ['触屏 / 鼠标', '触屏 / 键盘', '键盘', '鼠标'];

export interface GameVersion {
  id: string;
  slug: string;
  title: string;
  category: string;
  input_mode: string;
  description: string;
  instructions: string;
  score_unit: string;
  score_order: 'asc' | 'desc';
  ruleset: string;
  filename: string;
  preview_token: string;
  created_at: number;
  published_at: number | null;
  current_version: string | null;
  source_author: string | null;
  source_url: string | null;
  source_license: string | null;
  source_ai_tool: string | null;
  ranked_version: string | null;
  definition: string | null;
  hidden: number;
  featured: number | null;
  cover_digest: string | null;
  saves: number;
}

const versionFields = `
  v.id, v.slug, v.title, v.category, v.input_mode, v.description, v.instructions,
  v.score_unit, v.score_order, v.ruleset, v.filename, v.preview_token,
  v.created_at, v.published_at, g.current_version,
  s.author AS source_author, s.original_url AS source_url, s.license AS source_license, s.ai_tool AS source_ai_tool,
  r.version_id AS ranked_version, d.definition, coalesce(o.hidden, 0) AS hidden, o.featured, c.digest AS cover_digest,
  EXISTS(SELECT 1 FROM game_version_files f WHERE f.version_id=v.id AND f.path='youzuoji-save.js') AS saves
`;
const versionQuery = `
  SELECT ${versionFields} FROM game_versions v
  JOIN games g ON g.slug = v.slug
  LEFT JOIN game_version_sources s ON s.version_id = v.id
  LEFT JOIN ranked_game_versions r ON r.version_id = v.id
  LEFT JOIN board_definitions d ON d.version_id = v.id
  LEFT JOIN game_operations o ON o.slug = g.slug
  LEFT JOIN game_covers c ON c.slug = g.slug
`;

export function currentVersions() {
  return database().prepare(`${versionQuery} WHERE g.current_version = v.id ORDER BY v.published_at DESC, v.slug`)
    .all() as unknown as GameVersion[];
}

export function publicCatalog() {
  return currentVersions().filter((v) => !v.hidden).map((v) => gamePresentation(v));
}

export function publishedGame(slug: string) {
  return database().prepare(`${versionQuery} WHERE g.current_version = v.id AND v.slug = ? AND coalesce(o.hidden, 0) = 0`)
    .get(slug) as GameVersion | undefined;
}

export function allVersions() {
  return database().prepare(`${versionQuery} ORDER BY v.created_at DESC`)
    .all() as unknown as GameVersion[];
}

export function findVersion(id: string) {
  return database().prepare(`${versionQuery} WHERE v.id = ?`).get(id) as GameVersion | undefined;
}

function bundleUrl(version: GameVersion, preview: boolean) {
  const path = preview
    ? `/preview/${version.id}/${version.preview_token}/index.html`
    : `/games/${version.id}/index.html`;
  return new URL(path, gameOrigin).href;
}

function gameSource(version: GameVersion) {
  if (!version.source_author || !version.source_url || !version.source_license) return null;
  return {
    author: version.source_author,
    url: version.source_url,
    license: version.source_license,
    aiTool: version.source_ai_tool,
  };
}

export function supportsSaves(version: GameVersion) {
  if (!version.saves || version.source_author) return false;
  // Never expose an original's progress to an unrelated upload at the same slug.
  const builtIn = originals.find(g=>g.fields.slug===version.slug);
  return !builtIn || (!!version.ranked_version && !version.definition && version.ruleset===builtIn.fields.ruleset);
}

export function gamePresentation(version: GameVersion, preview = false) {
  const ranking = version.ranked_version ? rankingBoardFor(version) : null;
  const art=ranking && !version.definition
    ? originals.some(g=>g.fields.slug===version.slug) ? 'originals' : version.ruleset==='v1' && season.some(g=>g.fields.slug===version.slug&&g.fields.ruleset==='v1') ? 'season' : null
    : null;
  return {
    slug: version.slug,
    versionId: version.id,
    saves: !preview && supportsSaves(version),
    featured: version.featured,
    coverUrl: version.cover_digest ? `/api/covers/${version.slug}?v=${version.cover_digest}` : art?`/art/${art}/${version.slug}.svg`:null,
    title: version.title,
    category: version.category,
    inputMode: version.input_mode,
    description: version.description,
    instructions: version.instructions,
    scoreUnit: version.score_unit,
    scoreOrder: version.score_order,
    ruleset: version.ruleset,
    assetUrl: bundleUrl(version, preview),
    source: gameSource(version),
    rankedVersion: preview || !ranking ? null : version.ranked_version,
    ranking,
  };
}

export function versionSummary(version: GameVersion) {
  const status: 'published' | 'historical' | 'draft' = version.current_version === version.id
    ? 'published' : version.published_at ? 'historical' : 'draft';
  return {
    id: version.id,
    slug: version.slug,
    title: version.title,
    filename: version.filename,
    hidden: !!version.hidden,
    status,
  };
}

export const emptyVersionFields = {
  title: '', slug: '', category: '解谜', input_mode: '触屏 / 键盘',
  description: '', instructions: '', score_unit: '步', score_order: 'asc', ruleset: 'v1',
  source_author: '', source_url: '', source_license: '', source_ai_tool: '',
};

const tideFields = {
  title: '潮汐信标',
  slug: 'tide-beacon',
  category: '解谜',
  input_mode: '触屏 / 键盘',
  description: '沿着浅滩，把第一束光送到灯塔。',
  instructions: '点击相邻的浅滩，或使用方向键移动信标。抵达右下角的灯塔后结算步数，走得越少越好。',
  score_unit: '步',
  score_order: 'asc',
  ruleset: 'v1',
};

const courierFields = {
  title: '弯道快递',
  slug: 'bend-courier',
  category: '反应',
  input_mode: '触屏 / 键盘',
  description: '沿着日落大道，在 60 秒里送出尽可能多的快件。',
  instructions: '用左右方向键或屏幕按钮换道，车辆与门牌处于同一车道时自动送达。60 秒结算，送达件数越多越好。',
  score_unit: '件',
  score_order: 'desc',
  ruleset: 'v1',
};

const gardenerFields = {
  title: '像素园丁',
  slug: 'dot-gardener',
  category: '解谜',
  input_mode: '触屏 / 键盘',
  description: '种下藤蔓搭桥，踩蘑菇跳过断崖，用向日葵照亮六座花园。',
  instructions: '点击 Start 或按回车开始。用方向键移动，按空格种植或拔起面前的植物。触屏点击地面移动，上方切换种子，点击角色操作面前的植物。六关通关后按各关用时之和结算。',
  score_unit: '秒',
  score_order: 'asc',
  ruleset: 'v1',
  source_author: 'bunhine0452',
  source_url: 'https://bunhine0452.github.io/ai-game-designer/games/dot-gardener/',
  source_license: 'MIT',
  source_ai_tool: 'Claude Code',
};

const fireflyFields = {
  title: '拾萤',
  slug: 'firefly',
  category: '休闲',
  input_mode: '触屏 / 鼠标',
  description: '走进夜林，用一分钟收集各色萤火虫。',
  instructions: '点击或轻触发光的萤火虫。金、绿、蓝、粉分别值 10、20、30、50 分，猫头鹰也会来抢。60 秒结算，分数越高越靠前。',
  score_unit: '分',
  score_order: 'desc',
  ruleset: 'v1',
  source_author: 'Srikanth-AD',
  source_url: 'https://github.com/Srikanth-AD/100games/blob/8d805f98a120e1185041aa9c55828e83f8903b84/game-91-firefly/index.html',
  source_license: 'MIT',
  source_ai_tool: 'Claude Code',
};

const metronomeFields = {
  title: '节拍摆',
  slug: 'metronome',
  category: '反应',
  input_mode: '触屏 / 键盘',
  description: '盯紧摆针，在越来越快的节奏里接住连击。',
  instructions: '摆针经过中线时，点击击拍按钮或按空格。越接近中线，得分越高。漏拍或偏拍会打断连击，每命中 8 拍就加速一次。挑战持续 60 秒。',
  score_unit: '分',
  score_order: 'desc',
  ruleset: 'v1',
  source_author: 'Srikanth-AD',
  source_url: 'https://github.com/Srikanth-AD/100games/blob/8d805f98a120e1185041aa9c55828e83f8903b84/game-77-metronome/index.html',
  source_license: 'MIT',
  source_ai_tool: 'Claude Code',
};

const spindleFields = {
  title: '绕线工坊',
  slug: 'spindle',
  category: '休闲',
  input_mode: '触屏 / 鼠标',
  description: '沿着圆圈慢慢转动线轴，把散开的线收回来。',
  instructions: '沿线轴周围的虚线圈顺时针拖动。逆时针会退线，碰到红色线结会暂时减速。每绕满一轴额外获得 50 分，60 秒后结算。',
  score_unit: '分',
  score_order: 'desc',
  ruleset: 'v1',
  source_author: 'Srikanth-AD',
  source_url: 'https://github.com/Srikanth-AD/100games/blob/8d805f98a120e1185041aa9c55828e83f8903b84/game-61-spindle/index.html',
  source_license: 'MIT',
  source_ai_tool: 'Claude Code',
};

const cloudStackFields = {
  title: '云端叠叠',
  slug: 'cloud-stack',
  category: '休闲',
  input_mode: '触屏 / 键盘',
  description: '趁云朵飘过，把彩色的云塔一层层叠上天空。',
  instructions: '点击画面或按空格让云朵落下。只有重叠的部分能留下，完美对齐还能补回一点宽度。云朵落空或叠满 99 层时结算。',
  score_unit: '层',
  score_order: 'desc',
  ruleset: 'v1',
};

const gardenFlowFields = {
  title: '花房巡线',
  slug: 'garden-flow',
  category: '解谜',
  input_mode: '触屏 / 鼠标',
  description: '转动水管，让清泉流进花房，唤醒每一朵花。',
  instructions: '点击水管可顺时针旋转 90°。把蓝色水滴连到所有花朵，开花后自动进入下一关。三关共用的旋转次数越少越好。',
  score_unit: '次',
  score_order: 'asc',
  ruleset: 'v1',
};

export const uploadSamples = new Map([
  ...originals.map(({fields}) => [fields.slug,fields] as [string,typeof tideFields]),
  ...season.map(({ fields }) => ['season-'+fields.slug, fields] as [string, typeof tideFields]),
  ...collection.map(({ fields }) => [fields.slug, fields] as [string, typeof tideFields]),
  ['1', tideFields], ['courier', courierFields], ['dot-gardener', gardenerFields], ['firefly', fireflyFields],
  ['metronome', metronomeFields], ['spindle', spindleFields],
  ['cloud-stack', cloudStackFields], ['garden-flow', gardenFlowFields],
  ['star-garden', {
    title: '星序花园', slug: 'star-garden', category: '休闲', input_mode: '触屏 / 鼠标',
    description: '按数字顺序，点亮花园里的六颗星。',
    instructions: '从 1 到 6 依次点击星星。每点亮一颗获得 1 分，全部点亮后结算。',
    score_unit: '分', score_order: 'desc', ruleset: 'v1',
  }],
]);

export function versionFieldsFrom(form: FormData) {
  return {
    title: textField(form, 'title'),
    slug: textField(form, 'slug'),
    category: textField(form, 'category'),
    input_mode: textField(form, 'input_mode'),
    description: textField(form, 'description'),
    instructions: textField(form, 'instructions'),
    score_unit: textField(form, 'score_unit'),
    score_order: textField(form, 'score_order'),
    ruleset: textField(form, 'ruleset'),
    source_author: textField(form, 'source_author'),
    source_url: textField(form, 'source_url'),
    source_license: textField(form, 'source_license'),
    source_ai_tool: textField(form, 'source_ai_tool'),
    board: {
      mode:textField(form,'board_mode') || 'auto', title:textField(form,'board_title'),
      min:textField(form,'board_min'),max:textField(form,'board_max'),spec:textField(form,'board_spec'),
    },
  };
}

function sourceFrom(fields: ReturnType<typeof versionFieldsFrom>) {
  const { source_author: author, source_url: url, source_license: license, source_ai_tool: aiTool } = fields;
  if (!author && !url && !license && !aiTool) return null;
  if (!author || !url || !license) throw new FormError('请一并填写原作者、原作链接和收录许可。');
  if (author.length > 100 || license.length > 160 || aiTool.length > 80) {
    throw new FormError('原作者最多 100 字，收录许可最多 160 字，AI 工具最多 80 字。');
  }

  const link = url.length <= 2048 && URL.canParse(url) ? new URL(url) : null;
  if (!link || !['https:', 'http:'].includes(link.protocol) || !link.hostname || link.username || link.password) {
    throw new FormError('原作链接须为有效的 HTTP 或 HTTPS 地址，最多 2048 字符。');
  }
  return { author, url: link.href, license, aiTool: aiTool || null };
}

export function validateDescription(fields: ReturnType<typeof versionFieldsFrom>) {
  if (!fields.title || fields.title.length > 48) throw new FormError('请填写 1–48 字的游戏名称。');
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(fields.slug) || fields.slug.length > 48) {
    throw new FormError('链接标识使用小写英文字母、数字和连字符，最多 48 字符。');
  }
  if (!categories.includes(fields.category) || !inputModes.includes(fields.input_mode)) {
    throw new FormError('请选择分类和操作方式。');
  }
  if (!fields.description || fields.description.length > 120 || !fields.instructions || fields.instructions.length > 500) {
    throw new FormError('请填写简介和玩法，简介最多 120 字，玩法最多 500 字。');
  }
}

export async function uploadVersion(fields: ReturnType<typeof versionFieldsFrom>, file: FormDataEntryValue | null) {
  validateDescription(fields);
  if (!fields.score_unit || fields.score_unit.length > 8 || !['asc', 'desc'].includes(fields.score_order)
    || !/^[a-z0-9-]{1,24}$/.test(fields.ruleset)) {
    throw new FormError('请填写成绩单位，并选择排序方向和有效的赛制标识。');
  }
  const source = sourceFrom(fields);
  let config;
  try {
    config = definitionFor(fields.board);
  } catch(error) {
    if (error instanceof TypeError) throw new FormError(error.message);
    throw error;
  }
  if (config && reservedBoard(fields.slug,fields.ruleset)) {
    throw new FormError('该赛制已保留给平台认证包。请更换赛制标识，例如 v2。');
  }
  if (!file || typeof file === 'string') throw new FormError('请选择 HTML 或 ZIP 游戏包。');
  const { html, files } = await readGamePackage(file);

  const db = database();
  db.exec('BEGIN IMMEDIATE');
  try {
    const official=fields.board.mode==='auto' && isRankedPackage(fields,html,files);
    const definition=config?JSON.stringify(config):null;
    // All ranking queries and in-flight tickets use the same (slug, ruleset) boundary.
    if (config || official) {
      const conflict=db.prepare(`
        SELECT 1 FROM game_versions v JOIN ranked_game_versions r ON v.id=r.version_id
        LEFT JOIN board_definitions b ON b.version_id=v.id
        WHERE v.slug=? AND v.ruleset=? AND
          (v.score_unit!=? OR v.score_order!=? OR b.definition IS NOT ?) LIMIT 1
      `).get(fields.slug,fields.ruleset,fields.score_unit,fields.score_order,definition);
      if (conflict) throw new FormError('该赛制已有不同的榜单规则。请改用新的赛制标识，以免混榜。',409);
    }
    const id = storeVersion(db, fields, file.name, html, files, official || !!config);
    if (definition) db.prepare('INSERT INTO board_definitions(version_id,definition) VALUES (?,?)').run(id,definition);
    if (source) {
      db.prepare(`
        INSERT INTO game_version_sources (version_id, author, original_url, license, ai_tool)
        VALUES (?, ?, ?, ?, ?)
      `).run(id, source.author, source.url, source.license, source.aiTool);
    }
    db.exec('COMMIT');
    return id;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function publishVersion(version: GameVersion) {
  const db = database();
  db.exec('BEGIN IMMEDIATE');
  try {
    setPublished(db, version.id, version.slug);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
