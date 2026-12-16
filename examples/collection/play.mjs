import { games } from './games.mjs';
import { newRound, move, comet, limits, maxActions, visibleScore } from './rules.mjs';

const $ = query => document.querySelector(query);
const game = games.find(g => g.slug === document.body.dataset.game);
const root = document.documentElement;
const scene = $('#scene'), hud = $('#hud'), note = $('#note'), play = $('#play');
const fruits = ['🍏','🍓','🍑','🍇','🍊','🍒'];
const gems = ['◆','▲','●'];
const arrows = ['↑','→','↓','←'];
const two = '<div class="controls"><button data-op="0">← 左</button><button data-op="1">右 →</button></div>';
const buttons = (items, render) => items.map((item, i) => render(item, i)).join('');
const tile = (i, label, cls = '', name = '') => '<button data-op="' + i + '" class="' + cls + '" ' +
  (name ? 'aria-label="' + name + '"' : '') + '>' + label + '</button>';
const grid = (n, html, cls = '') => '<div class="grid ' + cls + '" style="--n:' + n + '">' + html + '</div>';
let s, proof, startTime, selection, previousView, message = '', audio, played = -1;
const limit = limits[game.slug];
root.style.setProperty('--ink', game.ink);
root.style.setProperty('--light', game.light);
root.style.setProperty('--glow', game.glow);

function sound(i) {
  if (!audio || audio.state !== 'running') return;
  const tone = audio.createOscillator(), gain = audio.createGain();
  tone.frequency.value = [329.63, 392, 493.88, 587.33][i];
  tone.connect(gain); gain.connect(audio.destination);
  gain.gain.setValueAtTime(.035, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(.0001, audio.currentTime + .28);
  tone.start(); tone.stop(audio.currentTime + .29);
}

function intro(result) {
  $('#intro').hidden = false;
  $('#round').hidden = true;
  $('#icon').textContent = game.icon;
  $('h1').textContent = result ? s.score + ' ' + game.unit : game.title;
  $('#copy').textContent = result ? game.title + ' · 本局已完成' : game.instructions;
  play.textContent = result ? '再玩一局' : '开始挑战';
  play.focus({ preventScroll: true });
}

function start() {
  if (s && !s.done) return;
  if (game.slug === 'echo-isles' && window.AudioContext) {
    try { audio ??= new AudioContext(); audio.resume().catch(() => {}); } catch { /* Visual cues still work. */ }
  }
  proof = { seed: crypto.getRandomValues(new Uint16Array(1))[0] || 1, actions: [] };
  s = newRound(game.slug, proof.seed);
  selection = null; previousView = ''; message = ''; played = -1;
  $('#intro').hidden = true; $('#round').hidden = false;
  $('#title').textContent = game.icon + ' ' + game.title;
  window.Youzuoji.start();
  startTime = performance.now();
  paint(0);
  requestAnimationFrame(animate);
}

function view(t) {
  const turn = Math.floor(t / 800);
  const label = v => { note.textContent = message || v; };
  switch (game.slug) {
    case 'lantern-lane':
      label('第 ' + (s.level + 1) + ' / 3 巷 · 点灯会切换十字相邻的灯');
      return grid(s.size, buttons(s.board, (v, i) => tile(i, v ? '✦' : '·', v ? 'lit lamp' : 'lamp', (i+1) + (v ? ' 亮' : ' 暗'))));
    case 'ice-post':
      label('第 ' + (s.level+1) + ' / 3 站 · 滑到邮筒');
      return grid(s.size, buttons(s.board, (v,i) =>
        '<span class="' + (v === '#' ? 'rock' : '') + '">' + (i === s.pos ? '🐧' : v === 'M' ? '📮' : v === '#' ? '🧊' : '·') + '</span>'), 'ice') +
        '<div class="controls">' + buttons(arrows, (a, i) => tile(i, a)) + '</div>';
    case 'orchard-pairs':
      label('配对 ' + s.matched.length / 2 + ' / 6 · 翻开两张相同的卡');
      return grid(4, buttons(s.board, (v,i) => {
        const match = s.matched.includes(i);
        const open = match || s.face.includes(i) && (s.face.length === 1 || t < s.wait);
        return tile(i, open ? fruits[v] : '？', match ? 'matched' : open ? 'lit' : '', (i+1) + (open ? fruits[v] : ' 号果篮'));
      }), 'fruit');
    case 'prism-dock':
      label('选择一船，再选择空船或顶部同色的船');
      return '<div class="dock">' + buttons(s.stacks, (stack,i) => tile(i,
        buttons(stack, v => '<i class="c' + v + '">' + gems[v] + '</i>') + '<small>' + (i+1) + '</small>',
        selection === i ? 'selected' : '', '船 ' + (i+1))) + '</div>';
    case 'moon-math': {
      const q = s.questions[s.level];
      label('第 ' + (s.level + 1) + ' / 8 题 · 选择两个数字');
      return '<div class="equation">' + (selection === null ? '?' : q.numbers[selection]) + ' ' + q.op + ' ? = ' + q.target + '</div>' +
        '<div class="controls">' + buttons(q.numbers, (n, i) => tile(i,n, selection === i ? 'selected' : '')) + '</div>';
    }
    case 'paper-bridge':
      label('浮桥 ' + (s.level + 1) + ' / 10 · 选择最近一排的相邻格');
      return '<div class="bridge">' + s.rows.slice(s.level, s.level+3).reverse().map((row, i, all) =>
        '<div>' + buttons(row, (v, j) => i === all.length - 1 && Math.abs(j - s.col) <= 1 ?
          tile(j,v,'lit') : '<span>' + v + '</span>') + '</div>').join('') +
        '<div>' + [0,1,2,3,4].map(i=>'<b>' + (i === s.col ? '⛵' : '〜') + '</b>').join('') + '</div></div>';
    case 'echo-isles': {
      const elapsed = t - s.show - 250, index = Math.floor(elapsed / 480);
      const showing = index < s.length;
      const flash = showing && elapsed >= 0 && elapsed % 480 < 325 ? s.notes[index] : -1;
      if (flash !== -1 && index !== played) { sound(flash); played = index; }
      label(showing ? '记住闪光 · ' + s.length + ' 个音符' : '轮到你了 · ' + s.at + ' / ' + s.length);
      return grid(2, buttons(['贝','潮','风','月'], (name,i) => tile(i,name,'c' + i + (flash === i ? ' flash' : ''))), 'echo');
    }
    case 'comet-stop': {
      const waiting = t < s.start;
      label(waiting ? '刚才获得 ' + s.delta + ' 分' : '第 ' + (s.level+1) + ' / 6 次 · 在光环中心捕捉');
      return '<div class="track"><span style="left:' + s.targets[s.level - Number(waiting)] + '%"></span><b id="comet">✦</b></div>' +
        '<div class="controls">' + tile(0, '捕捉') + '</div>';
    }
    case 'reef-rescue':
      label(s.hit === turn ? '等待下一波…' : '点击小海豚');
      return grid(3, buttons(Array.from({ length: 9 }), (_,i) => tile(i, s.pods[turn] === i ?
        (s.hit === turn ? '✦' : '🐬') : i === (s.pods[turn] + 4) % 9 ? '🪼' : '〜', s.hit === turn ? 'matched' : '')), 'reef');
    case 'pollen-wind': {
      const row = Math.floor(t / 1000), flower = s.wind[row];
      label('靠近花朵，避开雨滴');
      return '<div class="sky"><div id="fall">' + [0,1,2].map(i => '<b>' + (i===flower?'🌼':i===(flower+1)%3?'💧':'') + '</b>').join('') +
        '</div><div class="bee"><b style="grid-column:' + (s.col+1) + '">🐝</b></div></div>' + two;
    }
    case 'sail-code': {
      const code = s.signals[s.level];
      label('第 ' + (s.level+1) + ' / 30 道旗语');
      return '<div class="signal ' + (code > 1 ? 'reverse' : '') + '"><strong>' + (code > 1 ? '逆风 · 反向' : '顺风 · 同向') +
        '</strong><b>' + (code % 2 ? '→' : '←') + '</b></div>' + two;
    }
    case 'honey-hive':
      label('相邻同色一起收取 · 连得越多分越高');
      return grid(6, buttons(s.board, (v,i) => v < 0 ? '<span></span>' : tile(i,['◆','▲','●','✿'][v],'c' + v)), 'honey');
  }
}

function paint(t) {
  const html = view(t);
  if (html !== previousView) { scene.innerHTML = html; previousView = html; }
  if (s.slug === 'comet-stop') $('#comet').style.left = (t < s.start ? s.mark : comet(s,t)) + '%';
  if (s.slug === 'pollen-wind') $('#fall').style.top = (t % 1000 * .071) + '%';
  hud.textContent = (limit ? Math.ceil((limit - t) / 1000) + ' s · ' : '') + visibleScore(s, t) + ' ' + game.unit;
}

function apply(t, p) {
  if (!move(s, t, p)) {
    if (s.slug === 'prism-dock') message = '只能移到空船或顶部同色且未满的船';
    if (s.slug === 'honey-hive') message = '试试两格以上的同色花蜜';
    return;
  }
  proof.actions.push([t, p]);
  if (s.done) {
    window.Youzuoji.finish(s.score, proof);
    intro(true);
  } else {
    if (s.slug === 'moon-math' && s.penalty) message = '再试一次 · 本题还可得 ' + Math.max(10,100-s.penalty) + ' 分';
    if (s.slug === 'echo-isles') { sound(p); if (s.at === 0) played = -1; }
    if (s.count === maxActions) message = '本局操作达到上限，请使用播放器的重开按钮。';
  }
}

function input(p) {
  if (!s || s.done) return;
  const t = Math.floor(performance.now() - startTime);
  if (limit && t >= limit) { apply(limit,99); return; }
  message = '';
  if (s.slug === 'prism-dock' || s.slug === 'moon-math') {
    if (selection === p) selection = null;
    else if (selection === null) {
      if (s.slug === 'moon-math' || s.stacks[p].length) selection = p;
    } else { apply(t, selection * 5 + p); selection = null; }
  } else apply(t,p);
  if (!s.done) paint(t);
}

function animate() {
  if (!s || s.done) return;
  const t = Math.floor(performance.now() - startTime);
  if (limit && t >= limit) { apply(limit,99); return; }
  if (limit || ['echo-isles','comet-stop','orchard-pairs'].includes(s.slug)) paint(t);
  requestAnimationFrame(animate);
}

scene.addEventListener('click', e => {
  const button = e.target.closest('[data-op]');
  if (button) input(Number(button.dataset.op));
});
document.addEventListener('keydown', e => {
  if (!s || s.done || e.repeat) return;
  const keys = s.slug === 'ice-post' ? ['ArrowUp','ArrowRight','ArrowDown','ArrowLeft']
    : s.slug === 'comet-stop' ? [' '] : ['pollen-wind','sail-code'].includes(s.slug) ? ['ArrowLeft','ArrowRight'] : [];
  const i = keys.indexOf(e.key);
  if (i !== -1) { e.preventDefault(); input(i); }
});
play.addEventListener('click',start);
intro(false);
window.Youzuoji.ready();
