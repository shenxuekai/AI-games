import { report } from './arcade.mjs';
import { createTower, drop, landingTime, position, summit } from './rules.mjs';

const stage = document.querySelector('main');
const stack = document.querySelector('#stack');
const glider = document.querySelector('#glider');
const guide = document.querySelector('#guide');
const sparks = document.querySelector('#sparks');
const title = document.querySelector('h1');
const tip = document.querySelector('#tip');
const button = document.querySelector('button');
const colors = [
  ['#fff8e4', '#eeb998'], ['#ffdaed', '#eb99c0'], ['#c0f9ee', '#6bc9d5'],
  ['#fff2a1', '#f8b96c'], ['#e1ddff', '#aea4e6'],
];
const step = 27;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
let tower;
let proof;
let elapsed;
let last;
let landing;
let active = false;

function shape(parent, tag, attributes) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  parent.append(element);
  return element;
}

function move(element, x, y) {
  element.setAttribute('transform', 'translate(' + x + ' ' + y + ')');
}

function cloud(parent, x, y, width, n) {
  const [light, shade] = colors[n % colors.length];
  const body = shape(parent, 'g', {});
  move(body, x, y);
  const r = Math.min(10, width / 2);
  shape(body, 'rect', { width, height: 27, rx: r, fill: shade, stroke: '#365785', 'stroke-width': 1.4 });
  shape(body, 'rect', { width: width - 2, x: 1, y: 1, height: 21, rx: r, fill: light });
  const bulbs = Math.floor(width / 24);
  for (let i = 0; i < bulbs; i++) {
    const cx = (i + .5) * width / bulbs;
    const ry = 6 + (i + n) % 3 * 1.6;
    shape(body, 'ellipse', { cx, cy: 4, rx: 11, ry, fill: light });
    shape(body, 'path', { d: 'M' + (cx - 6) + ' 2q4 -5 9 -4', stroke: '#fff', 'stroke-width': 2.4, 'stroke-linecap': 'round', fill: 'none' });
  }
  if (width < 32) return;
  const face = shape(body, 'g', { fill: '#334569' });
  move(face, width / 2, 11);
  for (const side of [-1, 1]) {
    shape(face, 'ellipse', { cx: side * 12, cy: 5, rx: 3.2, ry: 1.8, fill: '#f48ba0' });
    if (n % 3 === 1) {
      shape(face, 'path', { d: 'M' + (side * 9 - 2) + ' 1q2 -4 4 0', stroke: '#354366', 'stroke-width': 1.6, fill: 'none' });
    } else shape(face, 'ellipse', { cx: side * 9, cy: 0, rx: 1.6, ry: 2.3 });
  }
  shape(face, 'path', { d: 'M-3 2Q0 7 3 2', stroke: '#354366', 'stroke-width': 1.6, fill: 'none' });
}

function celebrate(x, y) {
  if (reduce) return;
  for (let i = 0; i < 10; i++) {
    const star = shape(sparks, 'path', { d: 'M0-6L2-2L6 0L2 2L0 6L-2 2L-6 0L-2-2Z', fill: i % 2 ? '#fff' : '#ffd34f' });
    const angle = i * Math.PI / 5;
    const translate = (r) => 'translate(' + (x + r * Math.cos(angle)) + 'px,' + (y + r * Math.sin(angle)) + 'px)';
    star.animate([{ transform: translate(10) }, { transform: translate(72), opacity: 0 }], 480).onfinish = () => star.remove();
  }
}

function topY() {
  return 258 - Math.min(3, tower.layers) * step;
}

function nextCloud() {
  elapsed = 0;
  landing = null;
  const y = topY() - step;
  guide.setAttribute('visibility', 'visible');
  guide.setAttribute('width', tower.width);
  move(guide, tower.left, y);
  cloud(glider, 0, 0, tower.width, tower.layers + 1);
  move(glider, position(tower, 0), y - 54);
}

function start() {
  if (active) return;
  active = true;
  stage.classList.add('playing');
  tower = createTower();
  proof = [];
  stack.replaceChildren();
  move(stack, 0, 0);
  cloud(stack, tower.left, topY(), tower.width, 0);
  title.textContent = '0 层';
  tip.textContent = '点击画面或按空格落下';
  button.textContent = '落下';
  nextCloud();
  last = performance.now();
  report('started');
  requestAnimationFrame(frame);
}

function release() {
  if (!active || landing) return;
  const millis = Math.floor(elapsed);
  proof.push(millis);
  landing = { x: position(tower, millis), result: drop(tower, millis), time: 0 };
}

function land() {
  tower = landing.result;
  glider.replaceChildren();
  guide.setAttribute('visibility', 'hidden');
  if (!tower.missed) {
    cloud(stack, tower.left, 258 - tower.layers * step, tower.width, tower.layers);
    move(stack, 0, step * Math.max(0, tower.layers - 3));
    if (stack.children.length > 12) stack.firstChild.remove();
    title.textContent = tower.layers + ' 层';
    tip.textContent = tower.perfect ? '完美对齐！' : '云朵变窄了';
    if (tower.perfect) celebrate(tower.left + tower.width / 2, topY());
  }
  if (!tower.over) {
    nextCloud();
    return;
  }
  active = false;
  stage.classList.remove('playing');
  tip.textContent = tower.layers === summit ? '登顶成功！' : '这一朵飘走了';
  button.textContent = '再玩一局';
  report('finished', { value: tower.layers, proof });
}

function frame(now) {
  const delta = document.hidden ? 0 : Math.max(0, Math.min(80, now - last));
  last = now;
  const y = topY() - step;
  if (landing) {
    landing.time += delta;
    const t = Math.min(1, landing.time / landingTime);
    move(glider, landing.x, y - 54 + t * t * (landing.result.missed ? 230 : 54));
    if (t === 1) land();
  } else {
    elapsed += delta;
    move(glider, position(tower, Math.floor(elapsed)), y - 54);
  }
  if (active) requestAnimationFrame(frame);
}

button.addEventListener('click', () => active ? release() : start());
stage.addEventListener('pointerdown', event => {
  if (active && event.isPrimary && event.button === 0) release();
});
document.addEventListener('keydown', event => {
  if (!['Space', 'Enter'].includes(event.code)) return;
  event.preventDefault();
  if (!event.repeat) active ? release() : start();
});

cloud(stack, 86, 225, 188, 0);
cloud(stack, 98, 198, 155, 1);
cloud(stack, 119, 171, 130, 2);
cloud(stack, 116, 144, 110, 3);
cloud(stack, 157, 101, 100, 4);
report('ready');
