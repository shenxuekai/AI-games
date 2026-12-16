export const levels = [
  ['P..#.', '...#.', '.#..M', '...#.', '#....'],
  ['...#..', '.#....', '.#..#.', '...M..', '..#..#', 'P....#'],
  ['#....P', '..#..#', '#.....', '...#..', '..#M.#', '....#.'],
];
export const directions = [[0,-1], [1,0], [0,1], [-1,0]];
export const limits = { 'reef-rescue': 20000, 'pollen-wind': 18000, 'sail-code': 20000 };
export const maxActions = 800;

function random(seed) {
  let n = seed;
  return size => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    return Math.floor(n / 4294967296 * size);
  };
}

function cross(board, p, n) {
  for (const [dx, dy] of [...directions, [0,0]]) {
    const x = p % n + dx, y = Math.floor(p / n) + dy;
    if (x >= 0 && x < n && y >= 0 && y < n) board[y * n + x] ^= 1;
  }
}

function lane(level) {
  const size = level === 0 ? 3 : 4;
  const board = Array(size * size).fill(1);
  const shapes = [[1,4,8], [0,3,7,10], [0,2,5,8,11,14]];
  for (const p of shapes[level]) cross(board, p, size);
  return { size, board };
}

function ice(level) {
  const cells = levels[level].join('');
  return { board: [...cells], size: levels[level].length, pos: cells.indexOf('P') };
}

function batch(n, build) { return Array.from({ length: n }, (_, i) => build(i)); }

export function newRound(slug, seed) {
  const rand = random(seed);
  const s = { slug, score: 0, level: 0, done: false, last: -1, count: 0 };
  switch (slug) {
    case 'lantern-lane': return Object.assign(s, lane(0));
    case 'ice-post': return Object.assign(s, ice(0));
    case 'orchard-pairs': {
      const board = batch(12, i => i % 6);
      for (let i = 11; i > 0; i--) {
        const j = rand(i + 1);
        [board[i], board[j]] = [board[j], board[i]];
      }
      return { ...s, board, face: [], matched: [], wait: 0 };
    }
    case 'prism-dock': return { ...s, stacks: [[0,1,2], [1,2,0], [2,0,1], [], []] };
    case 'moon-math': return { ...s, penalty: 0, questions: batch(8, i => {
      const numbers = batch(5, () => rand(9) + 1);
      const x = rand(5), y = (x + 1 + rand(4)) % 5;
      const op = ['+', '−', '×'][i % 3];
      const a = numbers[x], b = numbers[y];
      return { numbers, op, target: calculate(op, Math.max(a, b), Math.min(a, b)) };
    }) };
    case 'paper-bridge': return { ...s, col: 2, score: 5, rows: batch(10, i => batch(5,
      () => i > 1 && rand(7) === 0 ? '×2' : rand(4) ? '+' + (rand(7) + 1) : '−' + (rand(5) + 3))) };
    case 'echo-isles': return { ...s, notes: batch(12, () => rand(4)), length: 3, at: 0, show: 0 };
    case 'comet-stop': return { ...s, targets: batch(6, () => 15 + rand(71)), start: 0, mark: null };
    case 'reef-rescue': return { ...s, pods: batch(25, () => rand(9)), hit: -1 };
    case 'pollen-wind': return { ...s, col: 1, wind: batch(18, () => rand(3)) };
    case 'sail-code': return { ...s, signals: batch(30, () => rand(4)) };
    case 'honey-hive': {
      const board = batch(36, () => rand(4));
      board[1] = board[0];
      return { ...s, board };
    }
    default: throw new Error('Unknown game');
  }
}

function calculate(op, a, b) { return op === '+' ? a + b : op === '−' ? a - b : a * b; }

function advance(s, next) {
  if (++s.level === 3) s.done = true;
  else Object.assign(s, next(s.level));
}

export function comet(s, t) {
  const cycle = (t - s.start) / (1400 - s.level * 130) % 2;
  return 100 * (1 - Math.abs(1 - cycle));
}

export function honey(board, p) {
  if (board[p] < 0) return [];
  const group = [p];
  for (const cell of group) {
    for (const [dx,dy] of directions) {
      const x = cell % 6 + dx, y = Math.floor(cell / 6) + dy, next = y * 6 + x;
      if (x >= 0 && x < 6 && y >= 0 && y < 6 && board[next] === board[p] && !group.includes(next)) group.push(next);
    }
  }
  return group;
}

function collapse(board) {
  const next = Array(36).fill(-1);
  let column = 0;
  for (let x = 0; x < 6; x++) {
    let y = 5;
    for (let p = 30 + x; p >= 0; p -= 6) {
      if (board[p] >= 0) next[6 * y-- + column] = board[p];
    }
    if (y < 5) column++;
  }
  return next;
}

function collect(s, t) {
  while (s.level < 18 && t >= (s.level + 1) * 1000) {
    const flower = s.wind[s.level++];
    s.score = Math.max(0, s.score + (s.col === flower ? 10 : s.col === (flower + 1) % 3 ? -5 : 0));
  }
}

export function visibleScore(s, t) {
  if (s.slug !== 'pollen-wind') return s.score;
  const copy = { ...s };
  collect(copy, t);
  return copy.score;
}

function apply(s, t, p) {
  const limit = limits[s.slug];
  if (limit && t >= limit) {
    if (p !== 99 || t !== limit) return false;
    if (s.slug === 'pollen-wind') collect(s, t);
    s.done = true;
    return true;
  }
  switch (s.slug) {
    case 'lantern-lane':
      if (p >= s.board.length) return false;
      cross(s.board, p, s.size);
      s.score++;
      if (s.board.every(Boolean)) advance(s, lane);
      break;
    case 'ice-post': {
      if (p >= 4) return false;
      const [dx, dy] = directions[p];
      let pos = s.pos;
      while (true) {
        const x = pos % s.size + dx, y = Math.floor(pos / s.size) + dy;
        const to = y * s.size + x;
        if (x < 0 || y < 0 || x >= s.size || y >= s.size || s.board[to] === '#') break;
        pos = to;
        if (s.board[pos] === 'M') break;
      }
      if (pos === s.pos) return false;
      s.pos = pos;
      s.score++;
      if (s.board[pos] === 'M') advance(s, ice);
      break;
    }
    case 'orchard-pairs':
      if (p >= 12 || t < s.wait || s.matched.includes(p)) return false;
      if (s.face.length === 2) s.face = [];
      if (p === s.face[0]) return false;
      s.face.push(p);
      if (s.face.length === 2) {
        s.score++;
        if (s.board[p] === s.board[s.face[0]]) {
          s.matched.push(...s.face);
          s.face = [];
          if (s.matched.length === 12) s.done = true;
        } else s.wait = t + 620;
      }
      break;
    case 'prism-dock': {
      const from = s.stacks[Math.floor(p / 5)], to = s.stacks[p % 5];
      if (!from?.length || from === to || to.length === 3 || to.length && from.at(-1) !== to.at(-1)) return false;
      to.push(from.pop());
      s.score++;
      s.done = s.stacks.every(stack => !stack.length || stack.length === 3 && new Set(stack).size === 1);
      break;
    }
    case 'moon-math': {
      const q = s.questions[s.level], x = Math.floor(p / 5), y = p % 5;
      if (p >= 25 || x === y) return false;
      if (calculate(q.op, q.numbers[x], q.numbers[y]) === q.target) {
        s.score += Math.max(10, 100 - s.penalty);
        s.penalty = 0;
        if (++s.level === 8) s.done = true;
      } else s.penalty += 20;
      break;
    }
    case 'paper-bridge': {
      if (p >= 5 || Math.abs(p - s.col) > 1) return false;
      const tile = s.rows[s.level++][p];
      s.score = Math.max(0, calculate(tile[0], s.score, Number(tile.slice(1))));
      s.col = p;
      if (s.level === 10) s.done = true;
      break;
    }
    case 'echo-isles':
      if (p >= 4 || t < s.show + s.length * 480 + 250) return false;
      if (p !== s.notes[s.at++]) s.done = true;
      else if (s.at === s.length) {
        s.score = s.length;
        if (s.length === 12) s.done = true;
        else { s.length++; s.at = 0; s.show = t + 450; }
      }
      break;
    case 'comet-stop':
      if (p !== 0 || t < s.start) return false;
      s.mark = comet(s, t);
      s.delta = Math.max(0, Math.round(100 - 4 * Math.abs(s.mark - s.targets[s.level])));
      s.score += s.delta;
      s.start = t + 550;
      if (++s.level === 6) s.done = true;
      break;
    case 'reef-rescue': {
      const turn = Math.floor(t / 800);
      if (p >= 9 || s.hit === turn) return false;
      s.hit = turn;
      s.score = Math.max(0, s.score + (p === s.pods[turn] ? 10 : -3));
      break;
    }
    case 'pollen-wind':
      if (p > 1 || s.last >= 0 && t - s.last < 70) return false;
      collect(s, t);
      if (s.col === 0 && !p || s.col === 2 && p) return false;
      s.col += p ? 1 : -1;
      break;
    case 'sail-code': {
      if (p > 1 || s.last >= 0 && t - s.last < 100) return false;
      const signal = s.signals[s.level++];
      s.score = Math.max(0, s.score + (p === ((signal & 1) ^ (signal >> 1)) ? 10 : -5));
      if (s.level === 30) s.done = true;
      break;
    }
    case 'honey-hive': {
      if (p >= 36) return false;
      const group = honey(s.board, p);
      if (group.length < 2) return false;
      for (const i of group) s.board[i] = -1;
      s.score += group.length ** 2;
      s.board = collapse(s.board);
      s.done = !s.board.some((_, i) => honey(s.board, i).length > 1);
      if (s.board.every(x => x < 0)) s.score += 100;
      break;
    }
    default: return false;
  }
  return true;
}

export function move(s, t, p) {
  if (s.done || s.count >= maxActions || !Number.isInteger(t) || t < 0 || t < s.last || t > 3600000
      || !Number.isInteger(p) || p < 0 || p > 99 || !apply(s, t, p)) return false;
  s.last = t;
  s.count++;
  return true;
}

export function replay(slug, proof, elapsed) {
  if (!Number.isInteger(proof?.seed) || proof.seed < 1 || proof.seed > 65535
    || !Array.isArray(proof.actions) || !proof.actions.length || proof.actions.length > maxActions) return null;
  const state = newRound(slug, proof.seed);
  for (const action of proof.actions) {
    if (!Array.isArray(action) || action.length !== 2 || !Number.isInteger(action[0]) || action[0] > elapsed ||
      !move(state, action[0], action[1])) return null;
  }
  return state.done ? state.score : null;
}
