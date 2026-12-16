// SPINDLE by Srikanth-AD (MIT). Source revision in LICENSE.txt.
import { mountArcade } from './arcade.mjs';
import {
  createRound, guideRadius, height as H, spoolRadius as radius, spoolX, spoolY,
  stepRound, threadLength, threadPoint, tickMillis, totalTicks, width as W,
} from './rules.mjs';

import { fitCanvas } from './display.mjs';
const canvas = document.getElementById('cv');
const ctx = fitCanvas(canvas);
const action = document.getElementById('action');
const SPOOL_SIDES = 6;
let AC;
let round = createRound();
let state = 'menu';
let frameCount = 0;
let proof = [];
let pointer = null;
let pointerId = null;
let sampled = null;
let splitStroke = false;
let wind = null;
let windSoundTick = 0;
let popups = [];

function enableAudio() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  try {
    AC ??= new Audio();
    if (AC.state === 'suspended') void AC.resume().catch(() => {});
  } catch {
    AC = undefined;
  }
}

function sfx(type) {
  try {
    const o = AC.createOscillator();
    const g = AC.createGain();
    o.connect(g); g.connect(AC.destination);
    if (type === 'wind') {
      o.type = 'sine';
      o.frequency.setValueAtTime(660, AC.currentTime);
      o.frequency.exponentialRampToValueAtTime(880, AC.currentTime + 0.08);
      g.gain.setValueAtTime(0.1, AC.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + 0.12);
      o.start(); o.stop(AC.currentTime + 0.12);
    } else if (type === 'knot') {
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(300, AC.currentTime);
      o.frequency.exponentialRampToValueAtTime(150, AC.currentTime + 0.2);
      g.gain.setValueAtTime(0.2, AC.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + 0.22);
      o.start(); o.stop(AC.currentTime + 0.22);
    } else if (type === 'unwind') {
      o.type = 'triangle';
      o.frequency.setValueAtTime(440, AC.currentTime);
      o.frequency.exponentialRampToValueAtTime(220, AC.currentTime + 0.07);
      g.gain.setValueAtTime(0.08, AC.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + 0.09);
      o.start(); o.stop(AC.currentTime + 0.09);
    } else if (type === 'gameover') {
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(440, AC.currentTime);
      o.frequency.exponentialRampToValueAtTime(110, AC.currentTime + 0.7);
      g.gain.setValueAtTime(0.2, AC.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + 0.7);
      o.start(); o.stop(AC.currentTime + 0.7);
    } else if (type === 'complete') {
      o.type = 'triangle';
      o.frequency.setValueAtTime(523, AC.currentTime);
      o.frequency.setValueAtTime(659, AC.currentTime + 0.12);
      o.frequency.setValueAtTime(784, AC.currentTime + 0.24);
      o.frequency.setValueAtTime(1047, AC.currentTime + 0.36);
      g.gain.setValueAtTime(0.22, AC.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + 0.55);
      o.start(); o.stop(AC.currentTime + 0.55);
    }
  } catch(e) {}
}

class Popup {
  constructor(x, y, text, color) {
    this.x = x; this.y = y;
    this.text = text; this.color = color;
    this.life = 1; this.vy = -2;
  }
  update() { this.y += this.vy; this.life -= 0.018; }
  draw() {
    ctx.globalAlpha = Math.max(0, this.life);
    ctx.font = `bold ${Math.max(16, Math.floor(W * 0.05))}px system-ui, sans-serif`;
    ctx.fillStyle = this.color;
    ctx.textAlign = 'center';
    ctx.fillText(this.text, this.x, this.y);
    ctx.globalAlpha = 1;
  }
}

function drawSpool(cx, cy, sr, angle) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  // Spool body (hexagon)
  const woodColors = ['#8B5E3C', '#A0714F', '#8B5E3C', '#7A4F30', '#A0714F', '#7A4F30'];
  ctx.beginPath();
  for (let i = 0; i < SPOOL_SIDES; i++) {
    const a = (i / SPOOL_SIDES) * Math.PI * 2 - Math.PI / 2;
    const px = Math.cos(a) * sr, py = Math.sin(a) * sr;
    i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
  }
  ctx.closePath();
  // Wood fill
  const grad = ctx.createRadialGradient(0, 0, sr * 0.1, 0, 0, sr);
  grad.addColorStop(0, '#C8956A');
  grad.addColorStop(0.5, '#A0714F');
  grad.addColorStop(1, '#6B3F1E');
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = '#4a2a0a';
  ctx.lineWidth = 3;
  ctx.stroke();
  // Inner hub
  ctx.beginPath();
  ctx.arc(0, 0, sr * 0.38, 0, Math.PI * 2);
  ctx.fillStyle = '#6B3F1E';
  ctx.fill();
  ctx.strokeStyle = '#3a1a00';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Spokes
  ctx.strokeStyle = 'rgba(200,149,106,0.4)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < SPOOL_SIDES; i++) {
    const a = (i / SPOOL_SIDES) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * sr * 0.38, Math.sin(a) * sr * 0.38);
    ctx.lineTo(Math.cos(a) * sr * 0.85, Math.sin(a) * sr * 0.85);
    ctx.stroke();
  }
  // Center hole
  ctx.beginPath();
  ctx.arc(0, 0, sr * 0.14, 0, Math.PI * 2);
  ctx.fillStyle = '#1a0900';
  ctx.fill();
  ctx.restore();
  // Flanges (top and bottom plates)
  ctx.save();
  ctx.translate(cx, cy);
  const fw = sr * 1.3;
  const fh = sr * 0.22;
  for (const fy of [-sr * 0.62, sr * 0.62]) {
    ctx.beginPath();
    ctx.ellipse(0, fy, fw, fh, 0, 0, Math.PI * 2);
    const fg = ctx.createLinearGradient(-fw, fy - fh, fw, fy + fh);
    fg.addColorStop(0, '#6B3F1E');
    fg.addColorStop(0.5, '#A0714F');
    fg.addColorStop(1, '#6B3F1E');
    ctx.fillStyle = fg;
    ctx.fill();
    ctx.strokeStyle = '#3a1a00';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();
}

function drawThread() {
  if (round.remaining <= 0) return;
  ctx.beginPath();
  ctx.moveTo(...threadPoint(round, 0));
  for (let i = 1; i <= 40; i++) ctx.lineTo(...threadPoint(round, i / 40));
  ctx.strokeStyle = round.slowTicks ? '#ff9900' : '#d4a06a';
  ctx.lineWidth = round.slowTicks ? 3 : 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(...threadPoint(round, 1), 5, 0, Math.PI * 2);
  ctx.fillStyle = '#c8a060';
  ctx.fill();
}

function drawWindArrows(cx, cy, sr, isClockwise) {
  const arrowR = sr * 1.7;
  const color = isClockwise ? '#44dd44' : '#dd4444';
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.globalAlpha = 0.75;
  // Draw 3 curved arrows around spool
  for (let i = 0; i < 3; i++) {
    const startAngle = (i / 3) * Math.PI * 2 + (isClockwise ? 0.2 : -0.2);
    const endAngle = startAngle + (isClockwise ? 0.9 : -0.9);
    ctx.beginPath();
    ctx.arc(cx, cy, arrowR, startAngle, endAngle, !isClockwise);
    ctx.stroke();
    // Arrowhead
    const tipA = endAngle;
    const tipX = cx + Math.cos(tipA) * arrowR;
    const tipY = cy + Math.sin(tipA) * arrowR;
    const headA = tipA + (isClockwise ? Math.PI / 2 : -Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX + Math.cos(headA - 0.4) * 10, tipY + Math.sin(headA - 0.4) * 10);
    ctx.lineTo(tipX + Math.cos(headA + 0.4) * 10, tipY + Math.sin(headA + 0.4) * 10);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawProgressBar() {
  const threadLen = round.remaining;
  const MAX_THREAD = threadLength;
  const barW = Math.min(W * 0.7, 280);
  const barH = 18;
  const bx = (W - barW) / 2;
  const by = H * 0.83;
  // BG
  ctx.fillStyle = '#2a1a08';
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(bx, by, barW, barH, 8) : ctx.rect(bx, by, barW, barH);
  ctx.fill();
  // Fill
  const wound = MAX_THREAD - threadLen;
  const frac = Math.max(0, Math.min(1, wound / MAX_THREAD));
  if (frac > 0) {
    const grad = ctx.createLinearGradient(bx, 0, bx + barW * frac, 0);
    grad.addColorStop(0, '#c8a060');
    grad.addColorStop(1, '#ffd700');
    ctx.fillStyle = grad;
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(bx, by, barW * frac, barH, frac >= 1 ? 8 : [8, 0, 0, 8]);
    } else {
      ctx.rect(bx, by, barW * frac, barH);
    }
    ctx.fill();
  }
  // Border
  ctx.strokeStyle = '#6b3f1e';
  ctx.lineWidth = 2;
  ctx.beginPath();
  if (ctx.roundRect) {
    ctx.roundRect(bx, by, barW, barH, 8);
  } else {
    ctx.rect(bx, by, barW, barH);
  }
  ctx.stroke();
  // Label
  const wound2 = Math.round(MAX_THREAD - threadLen);
  ctx.font = `bold ${Math.max(11, Math.floor(W * 0.03))}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff8e7';
  ctx.fillText(`本轴进度 ${wound2}/${MAX_THREAD} 厘米`, W / 2, by + barH + 18);
}

function drawHUD() {
  const timeLeft = Math.ceil((totalTicks - round.tick) / 20);
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd700';
  ctx.fillText('得分 ' + Math.round(round.score), 14, 30);
  ctx.textAlign = 'center';
  ctx.fillStyle = timeLeft <= 10 ? '#ff7878' : '#f1d5a5';
  ctx.fillText(timeLeft + ' 秒', W / 2, 30);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#f1d5a5';
  ctx.fillText('完成 ' + round.roll + ' 轴', W - 14, 30);
  // Knot slow indicator
  if (round.slowTicks > 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff9900';
    ctx.font = `bold ${Math.max(12, Math.floor(W * 0.038))}px system-ui, sans-serif`;
    const pulse = 0.7 + 0.3 * Math.sin(frameCount * 0.2);
    ctx.globalAlpha = pulse;
    ctx.fillText('线结减速', W / 2, H * 0.14);
    ctx.globalAlpha = 1;
  }
}


function drawText(text, y, size, color) {
  ctx.font = 'bold ' + size + 'px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = color;
  ctx.fillText(text, W / 2, y);
}

function drawKnots() {
  for (const knot of round.knots) {
    if (knot.hits >= 2) continue;
    const [x, y] = threadPoint(round, knot.fraction);
    ctx.beginPath();
    ctx.arc(x, y, 7 + 1.2 * Math.sin(frameCount * 0.15), 0, 2 * Math.PI);
    ctx.fillStyle = knot.touching ? '#e27029' : '#a73833';
    ctx.fill();
    ctx.strokeStyle = '#ef9a6f';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}

function draw() {
  frameCount++;
  const background = ctx.createLinearGradient(0, 0, 0, H);
  background.addColorStop(0, '#301c1a');
  background.addColorStop(1, '#130e12');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(238,185,119,0.12)';
  for (let i = 0; i < 80; i++) {
    ctx.fillRect((Math.sin(i * 127.1) * 0.5 + 0.5) * W, (Math.sin(i * 311.7) * 0.5 + 0.5) * H, 1.5, 1.5);
  }
  if (state === 'menu') {
    drawSpool(spoolX, 122, 34, frameCount * 0.01);
    drawText('绕线工坊', 220, 40, '#ffdc9e');
    drawText('围着圆圈顺时针拖动线轴', 284, 18, '#f0d7b4');
    drawText('避开红色线结，绕满一轴有奖励', 316, 16, '#efbc93');
    drawText('60 秒积分挑战', 350, 15, '#f0d7b4');
    return;
  }

  ctx.save();
  ctx.strokeStyle = '#f5cb8577';
  ctx.setLineDash([5, 7]);
  ctx.beginPath();
  ctx.arc(spoolX, spoolY, guideRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  if (state === 'play' && (wind === 'wind' || wind === 'unwind')) {
    drawWindArrows(spoolX, spoolY, radius, wind === 'wind');
  }
  drawThread();
  drawKnots();
  drawSpool(spoolX, spoolY, radius, round.angle);
  drawProgressBar();
  drawHUD();
  for (const popup of popups) popup.draw();

  if (state === 'over') {
    ctx.fillStyle = 'rgba(15,9,10,0.88)';
    ctx.fillRect(0, 0, W, H);
    drawText('本局结束', 140, 32, '#ffdc9e');
    drawText(Math.round(round.score) + ' 分', 240, 52, '#fff3d4');
    drawText('已完成 ' + round.roll + ' 轴', 300, 20, '#efbc93');
  }
}

function readPointer(event) {
  const bounds = canvas.getBoundingClientRect();
  const x = Math.round((event.clientX - bounds.left) * W / bounds.width);
  const y = Math.round((event.clientY - bounds.top) * H / bounds.height);
  return x >= 0 && x <= W && y >= 0 && y <= H ? [x, y] : null;
}

function endStroke(event) {
  if (event.pointerId !== pointerId) return;
  pointerId = null;
  pointer = null;
  splitStroke = true;
}

canvas.addEventListener('pointerdown', event => {
  if (!clock.active || pointerId !== null || event.button !== 0) return;
  pointerId = event.pointerId;
  pointer = readPointer(event);
  canvas.setPointerCapture(pointerId);
});
canvas.addEventListener('pointermove', event => {
  if (event.pointerId === pointerId) pointer = readPointer(event);
});
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  canvas.addEventListener(name, endStroke);
}

const clock = mountArcade({
  tickMillis, totalTicks,
  reset() {
    enableAudio();
    round = createRound();
    proof = [];
    popups = [];
    pointer = sampled = pointerId = null;
    splitStroke = false;
    windSoundTick = 0;
    wind = null;
    state = 'play';
    action.hidden = true;
  },
  step(tick) {
    const next = splitStroke ? null : pointer;
    splitStroke = false;
    if (next?.[0] !== sampled?.[0] || next?.[1] !== sampled?.[1]) {
      sampled = next;
      proof.push(next ? [tick, ...next] : [tick]);
    }
    const event = stepRound(round, sampled);
    wind = event?.type;
    if (wind === 'complete') {
      popups.push(new Popup(W / 2, H * 0.34, '+50 分', '#ffdc9e'));
      sfx('complete');
    } else if (wind === 'knot' || wind === 'cleared') {
      popups.push(new Popup(event.x, event.y - 12, wind === 'knot' ? '线结' : '解开', '#efbc93'));
      if (wind === 'knot') sfx('knot');
    } else if ((wind === 'wind' || wind === 'unwind') && tick >= windSoundTick) {
      sfx(wind);
      windSoundTick = tick + 6;
    }
    popups = popups.filter(popup => { popup.update(); return popup.life > 0; });
  },
  draw,
  finish() {
    state = 'over';
    sfx('gameover');
    action.textContent = '再玩一局';
    action.hidden = false;
    return { value: Math.round(round.score), proof };
  },
});
action.addEventListener('click', clock.start);
