import { report } from './arcade.mjs';
import { createGarden, flow, rotate, totalGardens } from './rules.mjs';

const board = document.querySelector('#board');
const tip = document.querySelector('#tip');
const score = document.querySelector('#score');
const bloom = document.querySelector('#bloom');
const finish = document.querySelector('#finish');
const restart = document.querySelector('#restart');
let level = 0;
let garden;
let moves = [];
let changing = false;

const droplet = '<circle cx="50" cy="50" r="34" fill="#15798a" stroke="#fafff5" stroke-width="4"/>' +
  '<path d="M50 24Q19 67 50 71Q81 67 50 24" fill="#87f3f8"/><path d="M39 54Q40 62 47 62" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>';
const flower = '<g class="petals" stroke="#ae5243" stroke-width="2">' +
  Array.from({length: 6}, (_, i) => '<ellipse cx="50" cy="30" rx="13" ry="17" transform="rotate(' + i * 60 + ' 50 50)"/>').join('') +
  '<circle cx="50" cy="50" r="15" fill="#ffd46a"/></g>';
const sprig = '<path d="M56 77C8 73 18 42 13 30Q64 31 56 77" fill="#79ac73"/>' +
  '<path d="M51 67Q42 22 84 17Q90 57 51 67" fill="#aacd85"/><path d="M30 46L55 79M52 67L71 36" stroke="#40785a" stroke-width="4"/>';

function artwork(kind, mask) {
  let graphic = sprig;
  if (mask) {
    const path = ['V-3', 'H103', 'V103', 'H-3'].filter((_, bit) => mask & (1 << bit))
      .map(command => 'M50 50' + command).join('');
    graphic = '<g fill="none">' +
      '<path class="sleeve" d="' + path + '" stroke-width="30"/>' +
      '<circle class="sleeve" cx="50" cy="50" r="7.5" stroke-width="15"/>' +
      '<path class="water" d="' + path + '" stroke-width="19"/>' +
      '<circle class="water" cx="50" cy="50" r="5" stroke-width="10"/>' +
      '<path d="' + path + '" stroke="#fff" stroke-opacity=".5" stroke-width="4"/></g>';
    if (kind === 'source') graphic += droplet;
    else if (kind === 'flower') graphic += flower;
    else graphic += '<circle cx="50" cy="50" r="9" fill="#fff3"/>';
  }
  return '<svg viewBox="0 0 100 100" aria-hidden="true">' + graphic + '</svg>';
}

function update() {
  const { wet, count, complete } = flow(garden);
  Array.from(board.children).forEach((tile, i) => {
    tile.classList.toggle('wet', wet.has(i));
    if (garden.pipes.includes(i)) tile.setAttribute('aria-label',
      '水管 ' + (i + 1) + '，通向' + [...'上右下左'].filter((_, bit) => garden.tiles[i] & (1 << bit)).join('、')
        + (wet.has(i) ? '，已通水' : ''));
  });
  score.textContent = moves.length + ' 次';
  bloom.textContent = '开花 ' + count + ' / ' + garden.flowers.length;
  if (!complete) return;
  changing = true;
  tip.textContent = '水到了，花开了！';
  if (level + 1 < totalGardens) {
    setTimeout(() => loadLevel(level + 1), 850);
  } else {
    document.querySelector('#result').textContent = '三关共旋转 ' + moves.length + ' 次';
    board.inert = true;
    finish.hidden = false;
    restart.focus({ preventScroll: true });
    report('finished', { value: moves.length, proof: moves });
  }
}

function loadLevel(next) {
  level = next;
  changing = false;
  garden = createGarden(level);
  const { size, name, tiles, source, flowers } = garden;
  document.querySelector('#level').textContent = (level + 1) + '/' + totalGardens + ' · ' + name;
  tip.textContent = '旋转水管，把水引到每朵花';
  board.style.setProperty('--size', size);
  board.replaceChildren(...tiles.map((mask, index) => {
    const kind = !mask ? 'leaf' : index === source ? 'source' : flowers.includes(index) ? 'flower' : 'pipe';
    const tile = document.createElement(kind === 'pipe' ? 'button' : 'div');
    tile.className = 'tile ' + kind;
    tile.innerHTML = artwork(kind, mask);
    if (kind === 'pipe') {
      tile.type = 'button';
      tile.dataset.cell = index;
      let turns = 0;
      tile.addEventListener('click', () => {
        if (changing) return;
        if (!moves.length) report('started');
        moves.push(index);
        tiles[index] = rotate(tiles[index]);
        tile.firstChild.style.transform = 'rotate(' + (++turns * 90) + 'deg)';
        update();
      });
    } else if (mask) {
      tile.setAttribute('role', 'img');
      tile.setAttribute('aria-label', kind === 'source' ? '水源' : '花朵');
    }
    return tile;
  }));
  update();
}

restart.addEventListener('click', () => {
  moves = [];
  finish.hidden = true;
  board.inert = false;
  loadLevel(0);
});

loadLevel(0);
report('ready');
