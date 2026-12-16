// Only built-in, deterministic interpreters run on the server. The uploaded program never runs here.
export const defaults = {
  sequence: '6',
  path: 'S..#\n.#..\n...G',
  pairs: '1 2 3 1 3 2',
};

function integer(value, label) {
  if (!/^\d{1,16}$/.test(value) || !Number.isSafeInteger(Number(value))) throw new TypeError(label+'须为非负安全整数。');
  return Number(value);
}

function adjacent(a, b, width) {
  return Math.abs(a%width-b%width)+Math.abs(Math.floor(a/width)-Math.floor(b/width))===1;
}

function mapSpec(text) {
  const rows = text.replace(/\r/g,'').split('\n').map(s=>s.trim());
  const width = rows[0].length;
  const tiles = rows.join('');
  if (!width || width>20 || rows.length>20 || rows.some(r=>r.length!==width || !/^[S.G#]+$/.test(r)) ||
      tiles.split('S').length!==2 || tiles.split('G').length!==2) {
    throw new TypeError('地图最多 20 行 20 列，行宽一致。用 S 和 G 各标一个起终点，点号为路，# 为墙。');
  }
  const start=tiles.indexOf('S'), goal=tiles.indexOf('G');
  const distance=new Map([[start,0]]);
  for(const [at,d] of distance) {
    for(const next of [at-width,at+width,at-1,at+1]) {
      if (tiles[next] && tiles[next]!=='#' && adjacent(at,next,width) && !distance.has(next)) distance.set(next,d+1);
    }
  }
  if (!distance.has(goal)) throw new TypeError('地图的起点无法到达终点。');
  return {width,tiles,start,goal,shortest:distance.get(goal)};
}

export function definitionFor({mode,title,min,max,spec}) {
  if (mode==='auto' || mode==='local') return null;
  if (!['casual','sequence','path','pairs'].includes(mode)) throw new TypeError('榜单类型无效。');
  if (!title || title.length>32) throw new TypeError('请填写 1–32 字的榜单名称。');
  const minimum=integer(min,'成绩下限'), maximum=integer(max,'成绩上限');
  if (minimum>maximum) throw new TypeError('成绩下限不能大于上限。');
  const settings={kind:mode,title,minimum,maximum};
  if (mode==='casual') return settings;
  if (!spec || spec.length>600) throw new TypeError('请填写模板参数，最多 600 字。');
  if (mode==='sequence') {
    const count=integer(spec,'目标个数');
    if (count<2 || count>100 || minimum>count || maximum<count) throw new TypeError('目标个数须为 2 到 100，且在成绩范围内。');
    return {...settings, count};
  }
  if (mode==='path') {
    const map=mapSpec(spec);
    const first=Math.max(minimum,map.shortest);
    if (first+(first-map.shortest)%2>Math.min(2048,maximum)) throw new TypeError('成绩范围内没有可通过的步数。');
    return {...settings, map};
  }
  const cards=spec.split(/[\s,，]+/).map(s=>integer(s,'卡片编号'));
  if (cards.length<4 || cards.length>100 || cards.some(n=>cards.filter(v=>v===n).length!==2)) {
    throw new TypeError('填写 2 到 50 对卡片的排列，空格分隔，每个编号必须出现两次。');
  }
  if (maximum<cards.length/2 || minimum>1024) throw new TypeError('成绩范围内没有可通过的翻牌轮次。');
  return {...settings,cards};
}

// Each game submits only its choices. Board layout, move limits and scoring come from the stored definition.
export function replayBoard(config, proof, reported) {
  const allowed=n=>Number.isSafeInteger(n) && n>=config.minimum && n<=config.maximum;
  if (config.kind==='casual') return allowed(reported)?reported:null;
  const moves=Array.isArray(proof)?proof:proof?.moves;
  if (!Array.isArray(moves) || !moves.length || moves.length>2048 || !moves.every(Number.isSafeInteger)) return null;
  let value;
  if (config.kind==='sequence') {
    if (moves.length!==config.count || moves.some((n,i)=>n!==i+1)) return null;
    value=moves.length;
  } else if (config.kind==='path') {
    const {start,goal,tiles,width}=config.map;
    let at=start;
    for (const next of moves) {
      if (at===goal || !tiles[next] || tiles[next]==='#' || !adjacent(at,next,width)) return null;
      at=next;
    }
    if (at!==goal) return null;
    value=moves.length;
  } else if (config.kind==='pairs') {
    const found=new Set(), cards=config.cards;
    if (moves.length%2) return null;
    for (let i=0;i<moves.length;i+=2) {
      const a=moves[i],b=moves[i+1];
      if (a===b || cards[a]===undefined || cards[b]===undefined || found.has(a) || found.has(b)) return null;
      if (cards[a]===cards[b]) {found.add(a);found.add(b);}
    }
    if (found.size!==cards.length) return null;
    value=moves.length/2;
  } else return null;
  return allowed(value)?value:null;
}
