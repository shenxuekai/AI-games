import {$,init,start,finish,save,beep,button as btn,audioButton} from './runtime.mjs';
import {TICK,LIMIT,initial,step,trace,take,moves,switches} from './engine.mjs';
import {cost,points} from './score.mjs';
import {levels,levelName,chapters} from './rules.mjs';
import {scene} from './scene.mjs';

const main=document.querySelector('main');
let records=[],index=0,b,state,paths=[],ghosts=[],line='',last='',prev,view;
let timer=0,raf=0,stamp=0,playing=false,queue=[],held='',paused=false,watch=false;
import {hub,pretty} from './hub.mjs';
import {maps,restoreEcho,skins,canWear,stars,totalStars,rating,thresholds,challenge,decode,target,label,mailbox,dailyLevel,dayNumber} from './progress.mjs';
const progress=restoreEcho(await init())||restoreEcho([]);
records=progress.records;
let mode='main',day,duel,opponent=false,notice='';
const title=()=>mode==='main'?levelName(index):({daily:'每日',friend:'好友',hidden:'隐藏'})[mode]+' · '+label(index);
function screen(id){change('list',hub(progress,id,duel));}
function bestPath(){
  if(mode==='main')return records[index];
  if(mode==='hidden')return progress.bonus[index-60];
  if(mode==='daily'&&day===progress.daily?.day)return progress.daily.path;
}
const nextIndex=()=>Math.min(59,records.length);
function change(page,html){
  cancelAnimationFrame(raf);clearTimeout(timer);queue=[];held='';playing=false;paused=false;
  main.className=page;main.innerHTML=html;
}
function intro(){
  change('intro','<div class="shade"></div><div class="splash"><small>◈　NEON PARCEL　 /　01</small><h1>回声速递</h1>'+
    '<p>每次倒带，过去的你都会回来帮忙。</p><div class="actions">'+
    btn('play',records.length?'继续 · 第 '+(nextIndex()+1)+' 关':'开始配送','prime')+btn('levels','选关')+'</div>'+
    '<div class="quick">'+btn('daily','每日挑战')+btn('hidden','隐藏专线')+btn('friend','好友挑战')+btn('skins','更衣室')+'</div>'+
    '<span>★ '+totalStars(progress)+' / 180　已完成 '+records.length+' / 60 关</span></div>');
}
function select(chapter=Math.floor(nextIndex()/12)){
  const all=Array.from({length:12},(_,k)=>{
    const n=chapter*12+k,rec=records[n];
    return btn('level-'+n,'<b>'+String(n+1).padStart(2,'0')+'</b><small>'+(rec?stars(rating(n,rec)):n===records.length?'未完成':'未解锁')+'</small>',rec?'passed':n===records.length?'prime':'',n>records.length);
  });
  change('list','<section><header>'+btn('home','‹ 返回')+'<b>配送记录 · '+records.length+' / 60</b>'+audioButton()+'</header>'+
    '<nav>'+chapters.map((c,i)=>btn('chapter-'+i,c,i===chapter?'selected':'')).join('')+'</nav><div class="level-grid">'+all.join('')+'</div>'+
    '<p>先比通关数，再比总分身数和总用时。已过关卡可在暂停菜单回看最佳路线。</p></section>');
}
function begin(n,record,kind=mode,rival=false){
  mode=kind;opponent=rival;index=n;b=maps[n];watch=!!record;
  if(!watch)notice='';
  paths=record?record.split('/'):[];last=watch?paths.pop():'';
  ghosts=[];
  for(const path of paths)ghosts.push(trace(b,ghosts,path).track);
  change('mission','<header>'+btn('menu','☰')+'<b>'+title()+'</b><strong id="clock"></strong>'+audioButton()+'</header>'+
    '<div class="line"><i id="bar"></i></div><div class="hud"><span id="echo"></span><span id="plates"></span><span id="parcels"></span></div>'+
    '<div class="field"><canvas aria-label="配送地图，点击地面移动"></canvas></div>'+
    '<div id="hint" role="status"></div><footer>'+(watch?btn('back','退出回放'):(
      '<div class="pad">'+['L','U','D','R'].map((v,i)=>'<button type="button" data-dir="'+v+'" aria-label="'+['左','上','下','右'][i]+'">'+'←↑↓→'[i]+'</button>').join('')+'</div>'+
      '<div class="tools">'+(b.freeze?btn('freeze','停时'):'')+btn('retry','重走')+btn('lock','留影','prime')+btn('help','?')+'</div>'))+'</footer><div id="overlay" hidden></div>');
  view=scene(main.querySelector('canvas'),b,skins[progress.suit],n===0&&!progress.souvenir?mailbox:-1);
  reset();
  if(watch){playing=true;timer=setTimeout(tick,350);}
  const canvas=main.querySelector('canvas');
  canvas.addEventListener('pointerdown',e=>{
    if(watch||paused)return;
    const p=view.point(e);
    if(p<0||b.cells[p]==='#')return;
    const path=routeTo(p);
    if(path?.length){queue=path;held='';launch();}
    else if(p!==state.p)hint('路线暂不通，先点亮对应踏板，或稍后再试。');
  });
  for(const key of main.querySelectorAll('[data-dir]')){
    key.onpointerdown=e=>{e.preventDefault();key.setPointerCapture(e.pointerId);move(key.dataset.dir);};
    key.onpointerup=key.onpointercancel=key.onlostpointercapture=()=>{held='';};
    key.onclick=e=>{if(e.detail===0){move(key.dataset.dir);held='';}};
  }
  function draw(now){
    if(!paused||state.won)view.draw(state,ghosts,prev,(now-stamp)/TICK,now,queue.map(a=>a.p));
    raf=requestAnimationFrame(draw);
  }
  raf=requestAnimationFrame(draw);
}
// A tapped destination only plans movement within the current timeline.
function routeTo(target){
  const q=[{s:state,path:[]}],seen=new Set();
  for(const {s,path} of q){
    if(s.p===target)return path;
    const key=[s.p,s.clock%10,s.hold,s.latched,s.charge,Math.min(s.t,Math.max(0,...ghosts.map(g=>g.length)))].join();
    if(seen.has(key)||s.won||s.t>=LIMIT)continue;
    seen.add(key);
    for(const cmd of 'URDL.'){
      const next=step(b,s,ghosts,cmd);
      if(next&&(next.p!==s.p||cmd==='.'))q.push({s:next,path:[...path,{cmd,p:next.p}]});
    }
  }
}
function hint(t){$('hint').textContent=t;}
function advise(){
  const on=switches(b,state,ghosts);
  if(watch)return '全员回放 · 虚线是分身记录的路线';
  if(state.p===mailbox&&index===0&&!progress.souvenir)return '发现天台来信！本轮完成配送，解锁月光白。';
  if(state.charge)return '蓄电完成，踩下一块踏板即可持续供电。';
  if(state.hold)return '时间凝固 · 剩余 '+(state.hold*.2).toFixed(1)+' 秒';
  if(state.p===b.end&&state.bag!==b.packages)return '还有金色包裹没取到。';
  if('abc'.includes(b.cells[state.p])&&!(state.latched&(1<<'abc'.indexOf(b.cells[state.p]))))
    return '已踩住踏板！按「留影」或空格，让分身留在这里。';
  if(!state.t&&!ghosts.length){
    if(index===0)return '点上方的 A 圆盘，走上去再按「留影」。移动后开始计时。';
    if(b.cells.includes('+'))return '闪电能锁定一块踏板，省下一名分身。点 ? 查看机关。';
    return ['让分身踩住字母踏板，再去送件。','箭头会强制向前传送一格。','移动平台变青时可上桥。','F 停时 2.4 秒，红色光栅熄灭后可通过。','避开与分身同时踏入 !，紫环可传送。'][Math.floor(index/12)];
  }
  if(ghosts.length&&ghosts.length<b.plates.length&&on!==b.full&&!state.latched)return '与分身错开路线，去下一块踏板留影。';
  if(state.bag===b.packages)return on===b.full?'所有包裹到手，前往绿旗！':'保持全部踏板点亮，绿旗才能签收。';
  if(ghosts.length)return '分身会自动行动。收齐金色包裹，再去绿旗。';
  return '找字母圆盘，踩住后按「留影」。';
}
function hud(){
  $('clock').textContent=((LIMIT-state.t)*.2).toFixed(1)+' s';
  $('bar').style.width=100-state.t+'%';
  $('echo').textContent='回声 '+paths.length+' / '+b.max;
  const mask=switches(b,state,ghosts);
  $('plates').innerHTML=b.plates.map((_,i)=>'<b class="'+(mask&(1<<i)?'on':'')+'">'+'ABC'[i]+'</b>').join('');
  $('parcels').textContent='包裹 '+b.stars.filter((_,i)=>state.bag&(1<<i)).length+' / '+b.stars.length;
  if(!watch){
    main.querySelector('[data-action=lock]').disabled=paths.length>=b.max;
    if(b.freeze)main.querySelector('[data-action=freeze]').disabled=state.used;
  }
  hint(advise());
}
function reset(){
  clearTimeout(timer);playing=false;paused=false;held='';queue=[];state=initial(b);line='';prev=state.p;stamp=0;
  $('overlay').hidden=true;hud();
}
function move(d){
  if(watch||paused||!moves[d])return;
  held=d;queue=[{cmd:d}];launch();
}
function launch(){
  if(!playing){
    if(mode==='main')start();
    playing=true;beep(247);tick();
  }
}
function tick(){
  if(paused||!playing)return;
  const cmd=watch?last[line.length]:queue.shift()?.cmd||held||'.';
  const before=state;
  state=step(b,state,ghosts,cmd);
  if(!state){state=before;return reset();}
  stamp=performance.now();prev=before.p;line+=cmd;
  if(state.bag!==before.bag){beep(660,880,1108);view.burst(state.p,'#ffe074');}
  else if(cmd==='F'){beep(988,740,494);view.burst(state.p,'#8efcff');}
  else if(state.p===mailbox&&index===0&&prev!==state.p){beep(622,932,1244);view.burst(state.p,'#fff');}
  else if(state.p!==prev&&'abc'.includes(b.cells[state.p]))beep(440);
  hud();
  if(state.won){
    playing=false;paused=true;view.draw(state,ghosts,prev,1,stamp);
    if(watch){timer=setTimeout(()=>endWatch(),500);return;}
    const record=lastRecord();
    const prevStars=totalStars(progress),best=bestPath();
    if(mode!=='friend'){
      if(!best||cost(record)<cost(best)){
        if(mode==='main')records[index]=record;
        if(mode==='daily')progress.daily={day,path:record};
        if(mode==='hidden')progress.bonus[index-60]=record;
        notice='最佳路线已记录';
      }else notice='已保留更优路线';
      if(index===0&&!progress.souvenir&&take(b,record).track.includes(mailbox)){
        progress.souvenir=record;notice='收到天台来信 · 解锁月光白';
      }
      const now=totalStars(progress);
      if(thresholds.some(t=>t>prevStars&&t<=now))notice+=' · 开启隐藏专线';
      if(skins.some(s=>s[1]>prevStars&&s[1]<=now))notice+=' · 新装可用';
      save(progress);
    }
    if(mode==='main')finish(points(records),records);
    view.burst(state.p,'#8dffbf',42);beep(523,659,784,1046,1318);
    timer=setTimeout(()=>result(record),480);return;
  }
  if(state.t===LIMIT){
    overlay('本轮时间到','可以留下当前路线，或保留已有分身重新走。',
      btn('retry','重走')+btn('lock','留影','prime',paths.length>=b.max||state.p===b.start));return;
  }
  timer=setTimeout(tick,TICK);
}
function lastRecord(){return [...paths,line].join('/');}
function overlay(title,body,buttons){
  clearTimeout(timer);paused=true;held='';
  $('overlay').hidden=false;
  $('overlay').innerHTML='<section><h2>'+title+'</h2><p>'+body+'</p><div class="actions">'+buttons+'</div></section>';
}
function help(){
  overlay('线路手册','点地面、方向键或 WASD 移动。走上圆盘后按空格留影，分身将从起点重走，停在路线终点。保持全部圆盘亮起，收齐金色包裹，抵达绿旗。<br>ϟ 锁定下一块圆盘　→ 强制传送　= 青色可走<br>红光熄灭时可过，F 可冻结机关 2.4 秒。◎ 成对传送，! 避开同时经过的分身。<br>重走只清本轮。每次留影和最终配送各有 20 秒。',btn('resume','明白了','prime'));
}
function menu(){
  overlay('暂停配送','每关完成后保存最佳路线，未完成的路线仅本次有效。',btn('resume','继续','prime')+btn('retry','重走')+btn('undo','撤销留影','',!paths.length)+btn('again','重置本关')+(bestPath()?btn('best','最佳回放'):'')+(mode==='main'?btn('levels','选关'):btn('home','退出挑战')));
}
function endWatch(){
  if(opponent)return screen('rival');
  result([...paths,last].join('/'));
}
function result(record){
  const replayed=watch;
  watch=false;last=record;
  const rank=rating(index,record),diff=mode==='friend'?cost(record)-cost(duel.path):null;
  const message=mode==='friend'?(diff===0?'与好友打平':diff<0?'超越好友':'好友领先')+' · 对手 '+pretty(index,duel.path):
    replayed?'路线回放完成':notice;
  const forward=mode==='main'?btn('next',index===59?'章节总览':'下一关','prime'):btn('home','首页','prime');
  change('result','<section><small>DELIVERED　/　'+title()+'</small><h2>'+(index===59?'最后一盏灯亮了':'包裹已签收')+'</h2>'+
    '<h3><span class="stars">'+stars(rank)+'</span>　'+pretty(index,record)+'</h3><p>三星目标 · 至多 '+b.plates.length+' 影，合计 '+target(index)+' 秒内。少用分身可直接满星。</p><p>'+message+'</p>'+
    '<div class="actions">'+forward+btn('watch','全员回放')+btn('again','重试')+btn('share','生成挑战码')+(mode==='main'?btn('levels','选关'):'')+'</div>'+
    '<div hidden id="send"><p>复制这段挑战码，让朋友在「好友挑战」中粘贴。</p><textarea readonly id="share" aria-label="复制挑战码发给好友"></textarea></div></section>');
}
function action(key){
  if(main.className==='mission'&&state.won)return;
  if(key==='home')return intro();
  if(['skins','friend','hidden','daily'].includes(key))return screen(key);
  if(key.startsWith('wear-')){
    const i=+key.slice(5);
    if(canWear(progress,i)){progress.suit=i;save(progress);beep(554,831);screen('skins');}
    return;
  }
  if(key.startsWith('bonus-')){
    const i=+key.slice(6);
    if(totalStars(progress)>=thresholds[i])begin(60+i,null,'hidden');
    return;
  }
  if(key==='today'||key==='today-replay'){
    day=dayNumber();
    return begin(dailyLevel(day),key==='today-replay'&&progress.daily?.day===day?progress.daily.path:null,'daily');
  }
  if(key==='decode'){
    duel=decode($('code').value);
    if(!duel){$('invalid').textContent='挑战码无效，请完整粘贴通关路线。';return;}
    return screen('rival');
  }
  if(key==='duel'||key==='duel-replay')return begin(duel.n,key==='duel'?null:duel.path,'friend',key==='duel-replay');
  if(key==='share'){
    $('send').hidden=false;
    $('share').value=challenge(index,last);$('share').select();return;
  }
  if(key==='play')return begin(nextIndex(),null,'main');
  if(key==='levels')return select();
  if(key.startsWith('level-'))return begin(+key.slice(6),null,'main');
  if(key.startsWith('chapter-'))return select(+key.slice(8));
  if(key==='next')return index<59?begin(index+1):select(4);
  if(key==='watch')return begin(index,last);
  if(key==='best'&&bestPath())return begin(index,bestPath());
  if(key==='back')return endWatch();
  if(key==='again')return begin(index);
  if(key==='resume'){
    $('overlay').hidden=true;paused=false;if(playing)timer=setTimeout(tick,TICK);return;
  }
  if(key==='retry')return reset();
  if(key==='undo'){paths.pop();ghosts.pop();return reset();}
  if(key==='lock'){
    if(!line||state.p===b.start)return hint('先离开起点，走到发光的字母圆盘。');
    if(paths.length>=b.max||state.won)return;
    ghosts.push(trace(b,ghosts,line).track);paths.push(line);
    beep(780,520,360);view.burst(state.p,'#77f8ff');reset();return;
  }
  if(key==='freeze'&&b.freeze&&!state.used){queue=[{cmd:'F'}];launch();return;}
  if(key==='menu')return watch?endWatch():menu();
  if(key==='help')return help();
}
main.addEventListener('click',e=>{
  const a=e.target.closest('[data-action]');if(a)action(a.dataset.action);
});
window.addEventListener('keydown',e=>{
  if(main.className!=='mission'||e.ctrlKey||e.altKey||e.metaKey||watch)return;
  if(e.key==='Escape'&&!e.repeat&&!state.won)return action(state.t===LIMIT?'retry':paused?'resume':'menu');
  if(paused)return;
  const cmd=({arrowup:'U',arrowdown:'D',arrowleft:'L',arrowright:'R',w:'U',a:'L',s:'D',d:'R',f:'freeze',r:'retry',' ':'lock'})[e.key.toLowerCase()];
  if(cmd){e.preventDefault();if(!e.repeat)cmd.length===1?move(cmd):action(cmd);}
});
window.addEventListener('keyup',()=>{held='';});
window.addEventListener('blur',()=>{held='';});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing&&!paused&&!watch)menu();});
if(records.length&&records.length<60&&new URLSearchParams(location.search).get('resume')==='1')begin(nextIndex());
else intro();
