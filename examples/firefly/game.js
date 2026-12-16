// FIREFLY by Srikanth-AD (MIT). See LICENSE.txt for the permission notice and source revision.
import {
  captureFirefly, createRound, fireflyTypes, height as H, stepRound, tickMillis, totalTicks, width as W,
} from './rules.mjs';

import { fitCanvas } from './display.mjs';
const canvas = document.getElementById('c');
const ctx = fitCanvas(canvas);
const startButton = document.getElementById('start');
const parentOrigin = new URLSearchParams(location.search).get('parentOrigin');

let audioCtx;
let state = 'menu';
let round = createRound();
let captures = [];
let lastFrame = null;
let accumulator = 0;
let jar = { flies: [], glow: 0 };
let particles = [];
let tapEffects = [];
let trees = [];
let stars = [];

function report(type, payload = {}) {
  if (window.parent !== window && parentOrigin && /^https?:\/\/[^/]+$/.test(parentOrigin)) {
    window.parent.postMessage({ channel: 'youxia', version: 1, type, ...payload }, parentOrigin);
  }
}

function allowAudio() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  audioCtx ??= new Audio();
  if (audioCtx.state === 'suspended') void audioCtx.resume().catch(() => {});
}


function playSound(freq,dur,type='sine',vol=0.1){
  if(!audioCtx)return;
  const o=audioCtx.createOscillator(),g=audioCtx.createGain();
  o.type=type;o.frequency.value=freq;
  g.gain.setValueAtTime(vol,audioCtx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001,audioCtx.currentTime+dur);
  o.connect(g);g.connect(audioCtx.destination);o.start();o.stop(audioCtx.currentTime+dur);
}
function sndCatch(){playSound(800,0.15);setTimeout(()=>playSound(1000,0.1),60);setTimeout(()=>playSound(1200,0.12),120);}
function sndMiss(){playSound(400,0.1,'triangle',0.05);}
function sndOwl(){playSound(250,0.3,'triangle',0.1);setTimeout(()=>playSound(200,0.4,'triangle',0.08),200);}
function sndOwlCatch(){playSound(180,0.2,'sawtooth',0.08);}

function generateTrees(){
  trees=[];
  for(let i=0;i<8;i++){
    trees.push({
      x:i*W/7-20+Math.random()*30,
      h:H*0.3+Math.random()*H*0.25,
      w:30+Math.random()*40,
      shade:Math.random()*20
    });
  }
}

function generateStars(){
  stars=[];
  for(let i=0;i<60;i++){
    stars.push({x:Math.random()*W,y:Math.random()*H*0.4,size:Math.random()*2+0.5,twinkle:Math.random()*Math.PI*2});
  }
}


function startRound() {
  allowAudio();
  round = createRound();
  captures = [];
  jar = { flies: [], glow: 0 };
  particles = [];
  tapEffects = [];
  accumulator = 0;
  lastFrame = null;
  state = 'play';
  startButton.hidden = true;
  report('started');
}

function spawnSparks(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    particles.push({ x, y, vx: (Math.random() - 0.5) * 4, vy: (Math.random() - 0.5) * 4 - 1,
      life: 1, color, size: Math.random() * 3 + 1 });
  }
}

function tap(event) {
  if (state !== 'play' || event.button !== 0) return;
  const bounds = canvas.getBoundingClientRect();
  const x = Math.round((event.clientX - bounds.left) * W / bounds.width);
  const y = Math.round((event.clientY - bounds.top) * H / bounds.height);
  if (x < 0 || x > W || y < 0 || y > H) return;

  tapEffects.push({ x, y, r: 0, alpha: 1 });
  const fly = captureFirefly(round, x, y);
  if (!fly) {
    sndMiss();
    return;
  }
  captures.push([round.tick, x, y]);
  jar.flies.push({ color: fly.color, glow: fly.glow, y: Math.random(), pulse: Math.random() * Math.PI * 2 });
  jar.glow = Math.min(1, jar.glow + 0.08);
  sndCatch();
  spawnSparks(fly.x, fly.y, fly.color, 10);
}

function step() {
  const event = stepRound(round);
  if (event?.type === 'owl-arrived') sndOwl();
  if (event?.type === 'owl-caught') {
    sndOwlCatch();
    spawnSparks(event.x, event.y, '#553', 5);
  }
  for (const particle of particles) {
    particle.x += particle.vx;
    particle.y += particle.vy;
    particle.vy += 0.05;
    particle.life -= 0.02;
  }
  particles = particles.filter((particle) => particle.life > 0);
  for (const effect of tapEffects) {
    effect.r += 2;
    effect.alpha -= 0.04;
  }
  tapEffects = tapEffects.filter((effect) => effect.alpha > 0);
  jar.glow *= 0.998;

  if (round.tick === totalTicks) {
    state = 'over';
    playSound(300, 0.5, 'triangle', 0.1);
    startButton.textContent = '再玩一局';
    startButton.hidden = false;
    report('finished', { value: round.score, proof: captures });
  }
}


function drawTree(t){
  // Trunk
  ctx.fillStyle=`rgb(${15+t.shade},${20+t.shade},${10+t.shade})`;
  ctx.fillRect(t.x+t.w*0.35,H-t.h,t.w*0.3,t.h);
  // Canopy
  ctx.fillStyle=`rgb(${8+t.shade},${18+t.shade},${8+t.shade})`;
  ctx.beginPath();
  ctx.moveTo(t.x-10,H-t.h+20);
  ctx.lineTo(t.x+t.w/2,H-t.h-40);
  ctx.lineTo(t.x+t.w+10,H-t.h+20);
  ctx.closePath();ctx.fill();
  ctx.beginPath();
  ctx.moveTo(t.x-5,H-t.h-10);
  ctx.lineTo(t.x+t.w/2,H-t.h-70);
  ctx.lineTo(t.x+t.w+5,H-t.h-10);
  ctx.closePath();ctx.fill();
}

function drawFirefly(f){
  const brightness=0.4+Math.sin(f.pulse)*0.6;
  const glowR=f.size*3+brightness*8;

  // Outer glow
  const grad=ctx.createRadialGradient(f.x,f.y,0,f.x,f.y,glowR);
  grad.addColorStop(0,f.glow+(brightness*0.8)+')');
  grad.addColorStop(0.5,f.glow+(brightness*0.3)+')');
  grad.addColorStop(1,f.glow+'0)');
  ctx.fillStyle=grad;
  ctx.beginPath();ctx.arc(f.x,f.y,glowR,0,Math.PI*2);ctx.fill();

  // Body
  ctx.fillStyle=f.color;ctx.globalAlpha=0.6+brightness*0.4;
  ctx.beginPath();ctx.arc(f.x,f.y,f.size*0.5,0,Math.PI*2);ctx.fill();

  // Bright center
  ctx.fillStyle='#fff';ctx.globalAlpha=brightness*0.7;
  ctx.beginPath();ctx.arc(f.x,f.y,f.size*0.25,0,Math.PI*2);ctx.fill();
  ctx.globalAlpha=1;

  // Tiny wings
  ctx.fillStyle='rgba(255,255,255,0.15)';
  ctx.beginPath();ctx.ellipse(f.x-3,f.y-3,3,1.5,Math.sin(f.pulse*3)*0.3,0,Math.PI*2);ctx.fill();
  ctx.beginPath();ctx.ellipse(f.x+3,f.y-3,3,1.5,-Math.sin(f.pulse*3)*0.3,0,Math.PI*2);ctx.fill();
}

function drawOwl(){
  const { owl } = round;
  if(!owl.active)return;
  const x=owl.x,y=owl.y;
  const wingAngle=Math.sin(owl.flap)*0.5;

  ctx.save();ctx.translate(x,y);

  // Wings
  ctx.fillStyle='#3a2a1a';
  ctx.save();ctx.rotate(wingAngle);
  ctx.beginPath();ctx.ellipse(-20,0,22,8,0,0,Math.PI*2);ctx.fill();
  ctx.restore();
  ctx.save();ctx.rotate(-wingAngle);
  ctx.beginPath();ctx.ellipse(20,0,22,8,0,0,Math.PI*2);ctx.fill();
  ctx.restore();

  // Body
  ctx.fillStyle='#4a3520';
  ctx.beginPath();ctx.ellipse(0,5,12,18,0,0,Math.PI*2);ctx.fill();

  // Head
  ctx.fillStyle='#5a4530';
  ctx.beginPath();ctx.arc(0,-12,10,0,Math.PI*2);ctx.fill();

  // Eyes
  ctx.fillStyle='#ff0';
  ctx.beginPath();ctx.arc(-5,-14,4,0,Math.PI*2);ctx.fill();
  ctx.beginPath();ctx.arc(5,-14,4,0,Math.PI*2);ctx.fill();
  ctx.fillStyle='#000';
  ctx.beginPath();ctx.arc(-5,-14,2,0,Math.PI*2);ctx.fill();
  ctx.beginPath();ctx.arc(5,-14,2,0,Math.PI*2);ctx.fill();

  // Beak
  ctx.fillStyle='#a80';
  ctx.beginPath();ctx.moveTo(-3,-10);ctx.lineTo(0,-7);ctx.lineTo(3,-10);ctx.closePath();ctx.fill();

  // Ear tufts
  ctx.fillStyle='#4a3520';
  ctx.beginPath();ctx.moveTo(-8,-18);ctx.lineTo(-10,-26);ctx.lineTo(-4,-20);ctx.closePath();ctx.fill();
  ctx.beginPath();ctx.moveTo(8,-18);ctx.lineTo(10,-26);ctx.lineTo(4,-20);ctx.closePath();ctx.fill();

  ctx.restore();
}

function drawJar(){
  const jx=W/2,jy=H-50,jw=50,jh=70;
  const left=jx-jw/2,top=jy-jh;

  // Jar body
  ctx.fillStyle='rgba(180,200,220,0.1)';
  ctx.beginPath();
  ctx.moveTo(left+5,top+10);ctx.lineTo(left,jy);ctx.lineTo(left+jw,jy);ctx.lineTo(left+jw-5,top+10);
  ctx.closePath();ctx.fill();

  // Glass outline
  ctx.strokeStyle='rgba(180,220,255,0.3)';ctx.lineWidth=2;
  ctx.beginPath();
  ctx.moveTo(left+5,top+10);ctx.lineTo(left,jy);ctx.lineTo(left+jw,jy);ctx.lineTo(left+jw-5,top+10);
  ctx.closePath();ctx.stroke();

  // Lid
  ctx.fillStyle='rgba(150,150,150,0.4)';
  ctx.fillRect(left+2,top+5,jw-4,8);

  // Captured fireflies glow inside jar
  for(let i=0;i<jar.flies.length;i++){
    const jf=jar.flies[i];
    const fx=jx+(Math.sin(Date.now()*0.002+i*1.5))*15;
    const fy=top+15+(jh-20)*jf.y;
    const brightness=0.5+Math.sin(Date.now()*0.003+jf.pulse)*0.5;

    const grad=ctx.createRadialGradient(fx,fy,0,fx,fy,12);
    grad.addColorStop(0,jf.glow+(brightness*0.5)+')');
    grad.addColorStop(1,jf.glow+'0)');
    ctx.fillStyle=grad;
    ctx.beginPath();ctx.arc(fx,fy,12,0,Math.PI*2);ctx.fill();

    ctx.fillStyle=jf.color;ctx.globalAlpha=brightness*0.6;
    ctx.beginPath();ctx.arc(fx,fy,2,0,Math.PI*2);ctx.fill();
    ctx.globalAlpha=1;
  }

  // Overall jar glow
  if(jar.flies.length>0){
    const grad=ctx.createRadialGradient(jx,jy-jh/2,0,jx,jy-jh/2,jw);
    grad.addColorStop(0,`rgba(255,240,180,${jar.glow*0.2})`);
    grad.addColorStop(1,'rgba(255,240,180,0)');
    ctx.fillStyle=grad;
    ctx.beginPath();ctx.arc(jx,jy-jh/2,jw,0,Math.PI*2);ctx.fill();
  }

  // Count
  ctx.fillStyle='#fff';ctx.font='bold 14px system-ui, sans-serif';ctx.textAlign='center';
  ctx.fillText(jar.flies.length,jx,jy+16);
}

function draw(){
  const { score, totalCaught, fireflies, owl } = round;
  const timer = (totalTicks - round.tick) / 60;
  // Night sky
  const bg=ctx.createLinearGradient(0,0,0,H);
  bg.addColorStop(0,'#050818');bg.addColorStop(0.4,'#0a1225');bg.addColorStop(1,'#0a2015');
  ctx.fillStyle=bg;ctx.fillRect(0,0,W,H);

  // Stars
  if(state!=='menu'){
    for(const s of stars){
      s.twinkle+=0.02;
      ctx.fillStyle=`rgba(255,255,255,${0.3+Math.sin(s.twinkle)*0.3})`;
      ctx.beginPath();ctx.arc(s.x,s.y,s.size,0,Math.PI*2);ctx.fill();
    }
  }

  // Moon
  ctx.fillStyle='rgba(220,220,200,0.15)';
  ctx.beginPath();ctx.arc(W*0.8,H*0.1,35,0,Math.PI*2);ctx.fill();
  ctx.fillStyle='rgba(240,240,220,0.25)';
  ctx.beginPath();ctx.arc(W*0.8,H*0.1,25,0,Math.PI*2);ctx.fill();

  // Ground
  ctx.fillStyle='#0a1a0a';ctx.fillRect(0,H-80,W,80);
  ctx.fillStyle='#0c1f0c';
  // Grass tufts
  for(let gx=0;gx<W;gx+=8){
    const gh=5+Math.sin(gx*0.3)*3;
    ctx.fillRect(gx,H-80-gh,3,gh+2);
  }

  if(state==='menu'){
    // Animated fireflies on menu
    const t=Date.now()*0.001;
    for(let i=0;i<6;i++){
      const fx=W*0.2+i*W*0.12+Math.sin(t+i)*20;
      const fy=H*0.35+Math.cos(t*0.7+i*1.5)*30;
      const b=0.4+Math.sin(t*2+i)*0.6;
      const col=fireflyTypes[i%fireflyTypes.length];
      const grad=ctx.createRadialGradient(fx,fy,0,fx,fy,15);
      grad.addColorStop(0,col.glow+b*0.6+')');
      grad.addColorStop(1,col.glow+'0)');
      ctx.fillStyle=grad;ctx.beginPath();ctx.arc(fx,fy,15,0,Math.PI*2);ctx.fill();
      ctx.fillStyle=col.color;ctx.globalAlpha=b;
      ctx.beginPath();ctx.arc(fx,fy,3,0,Math.PI*2);ctx.fill();
      ctx.globalAlpha=1;
    }

    for(const t of trees)drawTree(t.x?t:Object.assign(t,{x:Math.random()*W,h:H*0.3,w:35,shade:10}));

    ctx.fillStyle='#ffe080';
    ctx.font='bold 48px system-ui, sans-serif';ctx.textAlign='center';
    ctx.shadowColor='#ff8';ctx.shadowBlur=20;
    ctx.fillText('拾萤',W/2,H*0.2);
    ctx.shadowBlur=0;
    ctx.font='16px system-ui, sans-serif';ctx.fillStyle='#acd';
    ctx.fillText('点击林间的萤火虫',W/2,H*0.58);
    ctx.fillText('猫头鹰也会来抢萤火虫',W/2,H*0.63);
    ctx.fillStyle='#fc0';ctx.fillText('金 10',W*0.2,H*0.70);
    ctx.fillStyle='#0f8';ctx.fillText('绿 20',W*0.4,H*0.70);
    ctx.fillStyle='#48f';ctx.fillText('蓝 30',W*0.6,H*0.70);
    ctx.fillStyle='#f6f';ctx.fillText('粉 50',W*0.8,H*0.70);
    ctx.font='20px system-ui, sans-serif';ctx.fillStyle='#fff';

    return;
  }

  // Trees
  for(const t of trees)drawTree(t);

  // Tap effects
  for(const te of tapEffects){
    ctx.strokeStyle=`rgba(255,255,200,${te.alpha})`;ctx.lineWidth=2;
    ctx.beginPath();ctx.arc(te.x,te.y,te.r,0,Math.PI*2);ctx.stroke();
  }

  // Fireflies
  for(const f of fireflies)drawFirefly(f);

  // Owl
  drawOwl();

  // Particles
  for(const p of particles){
    ctx.globalAlpha=p.life;ctx.fillStyle=p.color;
    ctx.beginPath();ctx.arc(p.x,p.y,p.size,0,Math.PI*2);ctx.fill();
  }
  ctx.globalAlpha=1;

  // Jar
  drawJar();

  // HUD
  ctx.fillStyle='rgba(0,0,0,0.5)';ctx.fillRect(0,0,W,36);
  ctx.font='bold 16px system-ui, sans-serif';ctx.textAlign='left';
  ctx.fillStyle='#ffe080';ctx.fillText('得分 '+score,10,25);
  ctx.textAlign='center';
  ctx.fillStyle=timer<10?'#f55':'#fff';
  ctx.fillText(Math.ceil(timer)+' 秒',W/2,25);
  ctx.textAlign='right';ctx.fillStyle='#aad';
  ctx.fillText('收集 '+totalCaught,W-10,25);

  // Owl warning
  if(owl.active){
    ctx.fillStyle='rgba(200,100,0,0.7)';ctx.font='bold 14px system-ui, sans-serif';ctx.textAlign='center';
    ctx.fillText('猫头鹰',owl.x,owl.y-35);
  }

  if(state==='over'){
    ctx.fillStyle='rgba(0,0,0,0.75)';ctx.fillRect(0,0,W,H);

    ctx.shadowColor='#ff8';ctx.shadowBlur=15;
    ctx.font='bold 42px system-ui, sans-serif';ctx.textAlign='center';
    ctx.fillStyle='#ffe080';ctx.fillText('夜色渐深',W/2,H*0.28);
    ctx.shadowBlur=0;

    ctx.font='26px system-ui, sans-serif';ctx.fillStyle='#fff';
    ctx.fillText('得分 '+score,W/2,H*0.39);
    ctx.font='18px system-ui, sans-serif';ctx.fillStyle='#aaa';
    ctx.fillText('收集 '+totalCaught+' 只',W/2,H*0.48);

    // Show jar contents summary
    const counts={};
    for(const jf of jar.flies){
      counts[jf.color]=(counts[jf.color]||0)+1;
    }
    let cy=H*0.55;
    for(const[col,cnt] of Object.entries(counts)){
      ctx.fillStyle=col;ctx.fillText(cnt+'x',W/2,cy);cy+=22;
    }

    ctx.font='20px system-ui, sans-serif';ctx.fillStyle='#fff';

  }
}


function gameLoop(now) {
  const delta = lastFrame === null ? 0 : Math.min(100, Math.max(0, now - lastFrame));
  lastFrame = now;
  if (state === 'play' && !document.hidden) {
    accumulator += delta;
    while (accumulator >= tickMillis && state === 'play') {
      accumulator -= tickMillis;
      step();
    }
  }
  draw();
  requestAnimationFrame(gameLoop);
}

startButton.addEventListener('click', startRound);
canvas.addEventListener('pointerdown', tap);
document.addEventListener('visibilitychange', () => { lastFrame = null; });
generateTrees();
generateStars();
requestAnimationFrame(gameLoop);
report('ready');
