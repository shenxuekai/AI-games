// METRONOME by Srikanth-AD (MIT). Source revision in LICENSE.txt.
import { mountArcade } from './arcade.mjs';
import { createRound, stepRound, tapBeat, tickMillis, totalTicks } from './rules.mjs';

import { fitCanvas } from './display.mjs';
const canvas = document.getElementById('c');
const ctx = fitCanvas(canvas);
const action = document.getElementById('action');
const W = canvas.width;
const H = canvas.height;
let audioCtx;
let state = 'menu';
let round = createRound();
let proof = [];
let rings = [];
let particles = [];
let flashAlpha = 0;
let flashColor = '#fff';
let feedbackText = '';
let feedbackTimer = 0;
let feedbackColor = '#fff';
let bgHue = 220;
let shakeX = 0;
let shakeY = 0;

function enableAudio() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  try {
    audioCtx ??= new Audio();
    if (audioCtx.state === 'suspended') void audioCtx.resume().catch(() => {});
  } catch {
    audioCtx = undefined;
  }
}

function playSound(freq, dur, type = 'sine', vol = 0.3) {
    if(!audioCtx)return;
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
    o.connect(g);
    g.connect(audioCtx.destination);
    o.start();
    o.stop(audioCtx.currentTime + dur);
}

function playTick() {
    playSound(800, 0.05, 'square', 0.15);
}

function playPerfect() {
    playSound(880, 0.15, 'sine', 0.25);
    setTimeout(() => playSound(1100, 0.15, 'sine', 0.2), 80);
}

function playGood() {
    playSound(660, 0.12, 'triangle', 0.2);
}

function playMiss() {
    playSound(200, 0.3, 'sawtooth', 0.2);
}

function spawnRing(x, y, color) {
    rings.push({ x, y, radius: 10, maxRadius: 120, life: 1, color });
}

function spawnParticles(x, y, color, count) {
    for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = Math.random() * 4 + 1;
        particles.push({
            x, y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: 1,
            color,
            size: Math.random() * 4 + 2
        });
    }
}

function draw() {
    ctx.save();
    ctx.translate(shakeX, shakeY);

    // Background
    const bgColor = `hsl(${bgHue % 360}, 30%, 8%)`;
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, W, H);

    // Flash
    if (flashAlpha > 0.01) {
        ctx.fillStyle = flashColor;
        ctx.globalAlpha = flashAlpha;
        ctx.fillRect(0, 0, W, H);
        ctx.globalAlpha = 1;
    }

    if (state === 'play' || state === 'over') {
        drawGameplay();
    }
    if (state === 'menu') {
        drawMenu();
    }
    if (state === 'over') {
        drawGameOver();
    }

    ctx.restore();
}

function drawGameplay() {
    const { angle: metAngle, score, combo, bpm } = round;
    const cx = W / 2;
    const cy = H * 0.5;
    const armLen = Math.min(W, H) * 0.3;
    const pivotY = cy - armLen * 0.3;

    // Beat markers on arc
    const arcRadius = armLen * 0.8;
    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, pivotY, arcRadius, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();

    // Center marker (target)
    ctx.strokeStyle = '#ffcc00';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, pivotY + arcRadius - 15);
    ctx.lineTo(cx, pivotY + arcRadius + 15);
    ctx.stroke();

    // Perfect zone indicator
    const perfectAngleSpan = 0.08 * Math.PI * 0.35;
    ctx.strokeStyle = 'rgba(255,204,0,0.3)';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx, pivotY, arcRadius, Math.PI * 0.5 - perfectAngleSpan, Math.PI * 0.5 + perfectAngleSpan);
    ctx.stroke();

    // Metronome arm
    const armAngle = metAngle * Math.PI * 0.35; // swing range
    const tipX = cx + Math.sin(armAngle) * armLen;
    const tipY = pivotY + Math.cos(armAngle) * armLen;

    // Arm shadow/glow
    ctx.strokeStyle = `hsla(${(bgHue + 60) % 360}, 80%, 50%, 0.3)`;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(cx, pivotY);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();

    // Main arm
    ctx.strokeStyle = '#eee';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, pivotY);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();

    // Pivot
    ctx.beginPath();
    ctx.arc(cx, pivotY, 6, 0, Math.PI * 2);
    ctx.fillStyle = '#888';
    ctx.fill();

    // Tip weight
    const weightGrad = ctx.createRadialGradient(tipX - 3, tipY - 3, 2, tipX, tipY, 18);
    weightGrad.addColorStop(0, `hsl(${(bgHue + 60) % 360}, 80%, 70%)`);
    weightGrad.addColorStop(1, `hsl(${(bgHue + 60) % 360}, 80%, 40%)`);
    ctx.beginPath();
    ctx.arc(tipX, tipY, 18, 0, Math.PI * 2);
    ctx.fillStyle = weightGrad;
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Rings
    rings.forEach(r => {
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
        ctx.strokeStyle = r.color;
        ctx.globalAlpha = r.life * 0.6;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.globalAlpha = 1;
    });

    // Particles
    particles.forEach(p => {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = p.life;
        ctx.fill();
        ctx.globalAlpha = 1;
    });

    // Feedback text
    if (feedbackTimer > 0) {
        ctx.textAlign = 'center';
        ctx.font = 'bold 40px system-ui, sans-serif';
        ctx.fillStyle = feedbackColor;
        ctx.globalAlpha = Math.min(feedbackTimer, 1);
        ctx.fillText(feedbackText, cx, cy + armLen * 0.7 + (1 - feedbackTimer) * -20);
        ctx.globalAlpha = 1;
    }

    // Score
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 28px system-ui, sans-serif';
    ctx.fillText(Math.floor(score) + ' 分', cx, 40);

    // Combo
    if (combo > 1) {
        ctx.fillStyle = '#ffcc00';
        ctx.font = 'bold 20px system-ui, sans-serif';
        ctx.fillText(`连击 ${combo}`, cx, 68);
    }

    // BPM
    ctx.fillStyle = '#888';
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText(`${bpm} BPM`, cx, H - 40);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#d7e6fb';
    ctx.fillText(Math.ceil((totalTicks - round.tick) / 60) + ' 秒', 18, 30);
}

function drawMenu() {
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(0, 0, W, H);

    ctx.textAlign = 'center';

    ctx.fillStyle = '#ffcc00';
    ctx.font = 'bold 48px system-ui, sans-serif';
    ctx.fillText('节拍摆', W / 2, H * 0.25);

    ctx.fillStyle = '#aaa';
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillText('摆针经过中线时击拍', W / 2, H * 0.25 + 45);

    // Demo metronome
    const t = Date.now() * 0.003;
    const dAngle = Math.sin(t) * 0.35 * Math.PI;
    const armLen = 100;
    const px = W / 2;
    const py = H * 0.5;
    ctx.strokeStyle = '#eee';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(px, py - 30);
    ctx.lineTo(px + Math.sin(dAngle) * armLen, py - 30 + Math.cos(dAngle) * armLen);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(px + Math.sin(dAngle) * armLen, py - 30 + Math.cos(dAngle) * armLen, 14, 0, Math.PI * 2);
    ctx.fillStyle = `hsl(${Date.now() * 0.05 % 360}, 70%, 60%)`;
    ctx.fill();

    // Center marker
    ctx.strokeStyle = '#ffcc00';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(px, py - 30 + armLen - 15);
    ctx.lineTo(px, py - 30 + armLen + 15);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,' + (0.5 + Math.sin(Date.now() * 0.004) * 0.3) + ')';
    ctx.font = '22px system-ui, sans-serif';

}

function drawGameOver() {
    const { score, bestCombo: maxCombo, bpm } = round;
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillRect(0, 0, W, H);

    ctx.textAlign = 'center';

    ctx.fillStyle = '#ff3366';
    ctx.font = 'bold 42px system-ui, sans-serif';
    ctx.fillText('本局结束', W / 2, H * 0.25);

    ctx.fillStyle = '#fff';
    ctx.font = 'bold 32px system-ui, sans-serif';
    ctx.fillText(`${Math.floor(score)} 分`, W / 2, H * 0.4);

    ctx.fillStyle = '#ffcc00';
    ctx.font = '22px system-ui, sans-serif';
    ctx.fillText(`最长连击 ${maxCombo}`, W / 2, H * 0.5);


    ctx.fillStyle = '#aaa';
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillText(`最终速度 ${bpm} BPM`, W / 2, H * 0.65);

    ctx.fillStyle = 'rgba(255,255,255,' + (0.5 + Math.sin(Date.now() * 0.004) * 0.3) + ')';
    ctx.font = '20px system-ui, sans-serif';

}


const feedback = {
  perfect: { text: '完美', color: '#ffcc00', play: playPerfect },
  good: { text: '不错', color: '#00ccff', play: playGood },
  miss: { text: '偏拍', color: '#ff6680', play: playMiss },
};

function tap() {
  if (!clock.active) return;
  const hit = tapBeat(round);
  if (!hit) return;
  proof.push(round.tick);
  const effect = feedback[hit];
  feedbackText = effect.text;
  flashColor = feedbackColor = effect.color;
  feedbackTimer = 1;
  flashAlpha = 0.3;
  effect.play();
  if (hit === 'miss') {
    shakeX = (Math.random() - 0.5) * 8;
    shakeY = (Math.random() - 0.5) * 8;
  } else {
    spawnRing(W / 2, H * 0.58, effect.color);
    spawnParticles(W / 2, H * 0.58, effect.color, hit === 'perfect' ? 20 : 10);
  }
}

const clock = mountArcade({
  tickMillis, totalTicks,
  reset() {
    enableAudio();
    round = createRound();
    proof = [];
    rings = [];
    particles = [];
    flashAlpha = feedbackTimer = shakeX = shakeY = 0;
    bgHue = 220;
    state = 'play';
    action.textContent = '击拍 · 空格';
  },
  step() {
    if (stepRound(round)) playTick();
    rings = rings.filter(ring => {
      ring.radius += 3;
      ring.life -= 0.025;
      return ring.life > 0;
    });
    particles = particles.filter(particle => {
      particle.x += particle.vx;
      particle.y += particle.vy;
      particle.vy += 0.05;
      particle.life -= 0.02;
      return particle.life > 0;
    });
    feedbackTimer = Math.max(0, feedbackTimer - 0.02);
    flashAlpha *= 0.92;
    shakeX *= 0.85;
    shakeY *= 0.85;
    bgHue += 0.05;
  },
  draw() {
    action.classList.toggle('on-beat', clock.active && round.tappedSwing !== round.swing && Math.abs(round.angle) < 0.13);
    draw();
  },
  finish() {
    state = 'over';
    action.textContent = '再玩一局';
    return { value: Math.floor(round.score), proof };
  },
});

action.addEventListener('click', () => clock.active ? tap() : clock.start());
canvas.addEventListener('pointerdown', event => { if (event.isPrimary && event.button === 0) tap(); });
document.addEventListener('keydown', event => {
  if (!clock.active || event.code !== 'Space') return;
  event.preventDefault();
  if (!event.repeat) tap();
});
