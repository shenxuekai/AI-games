import {games,palettes} from './games.mjs';
import {newRound,play,near,area,clash,clues,recipes,ray,torque,orbit,track,limit,realtime} from './rules.mjs';

const $=q=>document.querySelector(q);
const slug=document.body.dataset.slug;
const game=games.find(g=>g.slug===slug);
const {title,icon}=game;
const root=$('main');
palettes[game.palette].forEach((color,i)=>document.documentElement.style.setProperty(['--ink','--tint','--main','--paper'][i],color));
const range=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
const fruits=['🍎','🍐','🍇','🍓','🍊','🥝','🍋','🍒'];
const plants=['','🌿','🌳','🌸'];
const colors=['#d13654','#2868ba','#098461','#9d5610'];
const names=['红','蓝','绿','橙'];
const gems=['','◆','▲','●','✦','■','✿'];
const arrows=['↑','→','↓','←'];
const foods=['🥬','🍄','🧀','🌽','🥕'];
const goods=['🍵','🧵','🏺'];
const stuff=['🌾','🪵','🪨','🧺','⚙️','🧱','🛒','🏠','🛖'];
const labels=['林景','山景','湖景'];
const btn=(p,text,cls='',attr='')=>'<button type="button" data-op="'+p+'" class="'+cls+'" '+attr+'>'+text+'</button>';
const row=html=>'<div class="row">'+html+'</div>';
const line=html=>'<p class="line">'+html+'</p>';
const big=html=>'<strong class="big">'+html+'</strong>';
const grid=(n,html,rows=n)=>'<div class="grid" style="--n:'+n+';--rows:'+rows+'">'+html+'</div>';
const art=()=>'<img class="art" alt="" src="cover.svg">';
const gem=v=>'<i class="c'+v+'">'+gems[v]+'</i>';
const pillar=(items,count,render)=>'<span class="pillar">'+range(count,i=>'<span>'+(items[i]?render(items[i]):'')+'</span>')+'</span>';
const dot=(v)=>'<b style="color:'+colors[v]+'">●'+names[v]+'</b>';
const seed=()=>crypto.getRandomValues(new Uint32Array(1))[0]||1;
let s,proof,start,raf,busy=false,peekTimer,lastStage;
const timed=realtime.includes(slug);
const quiz=['kite-step','color-switch','parcel-sort'].includes(slug);
const stageTotal={'tide-beacon':5,'orchard-pairs':3,'prism-dock':3,'paper-bridge':3,'coral-front':3,'silk-road':3,'fox-circle':3,'wind-grid':3,'mirror-ray':5,'balance-bay':5,'orbit-window':8,'ink-mix':8,'peak-view':3,'stargazer':4,'windmill':3,'shadow-code':3,'pocket-loop':4,'kite-step':24,'parcel-sort':18,'color-switch':24,'wave-cut':15,'train-time':6};
const turnTotal={'tea-stall':10,'green-roof':24,'night-market':16,'bao-kitchen':12,'inn-lights':16,'line-grove':30,'gravity-well':8,'hill-slide':8,'star-foundry':25,'fruit-stack':35,'moss-chain':12,'rune-bag':40};
function scene() {
  const {n,stage,pos,turn}=s;
  const cells=fn=>grid(n,range(n*n,fn));
  switch(slug){
    case 'tide-beacon':
      return line('金色信标还剩 '+s.keys.length+' 枚 · 终点在右下角')+
        cells(i=>s.rocks.includes(i)?'<span class="rock">▲</span>':
          btn(i,i===pos?'⛵':s.keys.includes(i)?'⭐':i===n*n-1?'🏁':s.path.includes(i)?'◦':'·',
            i===pos?'active':near(n,pos).includes(i)?'next':s.keys.includes(i)?'gold':'','aria-label="航点 '+(i+1)+'"'));
    case 'orchard-pairs':
      return line((s.preview?'记住位置，点牌开始':'已翻 '+s.turn+' 张')+' · 每组 '+s.size+' 张')+
        grid(stage===1?4:stage===2?4:6,s.cards.map((v,i)=>btn(i,s.preview||s.up.includes(i)||s.matched.includes(i)?fruits[v]:'?',
          s.matched.includes(i)?'matched':s.up.includes(i)?'active':'','aria-label="第 '+(i+1)+' 张"')).join(''),stage===1?2:stage===2?4:3);
    case 'paper-bridge':
      return line('第 '+(turn+1)+' / '+s.rows.length+' 排 · 先看前路，再走高亮格')+
        '<div class="bridge">'+s.rows.slice(turn,turn+4).map((r,k)=>grid(n,r.map((v,i)=>k?'<span>'+v+'</span>':
          btn(i,v,'',v==='×'||Math.abs(i-pos)>1?'disabled':'')).join(''),1)).reverse().join('')+
        grid(n,range(n,i=>'<span>'+(i===pos?'⛵':'')+'</span>'),1)+'</div>';
    case 'prism-dock':
      return line(s.sel<0?'选择一船，移动最上方的晶石':'选择空船或相同颜色的船')+
        '<div class="boats">'+s.boats.map((b,i)=>btn(i,pillar(b,s.cap,gem),s.sel===i?'active':'','aria-label="船 '+(i+1)+'"')).join('')+'</div>'+
        btn(98,'重新排本关 · +1 次','minor');
    case 'tea-stall':
      return art()+big((s.crowd<8?'🌧 雨天':s.crowd>=12?'🎉 节庆':'☀ 晴天')+' · '+s.stock+' 杯')+
        line('预计客流 '+s.crowd+' 人 · 售价每提高 1 枚，少约 2 位顾客')+
        row(range(4,i=>btn(i,i+3+' 枚')));
    case 'green-roof':
      return line('播种 → 浇水 → 成熟 → 采收 · '+(3-turn%3)+' 天后降雨')+
        cells(i=>btn(i,['＋','🌱','🌿','🍅'][s.board[i]],s.board[i]===3?'gold':''));
    case 'night-market':
      return line('买入或卖出一件 · 现金 '+s.score+' · 仓库 '+s.stock.reduce((a,b)=>a+b)+'/4')+
        goods.map((v,i)=>row(big(v+' '+s.prices[i])+btn(i,'进货','',s.prices[i]>s.score||s.stock.reduce((a,b)=>a+b)>=4?'disabled':'')+
          btn(i+3,'卖出 ×'+s.stock[i],'',s.stock[i]?'':'disabled'))).join('')+btn(6,'等待一天','minor');
    case 'bao-kitchen':
      return line('按从左到右的顺序配料')+big(s.order.map((v,i)=>i<s.pos?'✓':foods[v]).join(' '))+
        row(foods.map((v,i)=>btn(i,v,'food')).join(''));
    case 'inn-lights':
      return big('🧳 '+labels[s.want]+' · '+s.nights+' 晚')+line('同景观奖励 5 枚 · 每间每晚赚 3 枚')+
        grid(2,range(4,i=>btn(i,labels[i%3]+'<br>'+(s.rooms[i]?'余 '+s.rooms[i]+' 晚':'空房'),'',s.rooms[i]?'disabled':'')))+btn(4,'谢绝来客','minor');
    case 'coral-front':{
      const owned=area(n,0,i=>s.board[i]===s.board[0]);
      return line('从左上角扩张 · 已接通 '+owned.length+'/'+n*n)+
        cells(i=>'<span class="'+(owned.includes(i)?'owned':'')+'">'+gem(s.board[i]+1)+'</span>')+
        row(range(stage+2,i=>btn(i,gem(i+1),'',s.board[0]===i?'disabled':'')));
    }
    case 'silk-road':
      return line('💧 '+s.water+' 滴 · 🌴 +4 水 · 🌪 −3 水 · 数字为香料')+
        cells(i=>btn(i,i===pos?'🐫':i===n*n-1?'🏁':s.board[i]===-1?'🌴':s.board[i]===-2?'🌪':s.board[i]||'·',
          i===pos?'active':near(n,pos).includes(i)?'next':''));
    case 'fox-circle':
      return line('余 '+s.lives+' 次机会 · 在草地种树，封住小狐路线')+
        cells(i=>btn(i,i===s.fox?'🦊':s.walls.includes(i)?'🌳':'·',s.walls.includes(i)?'owned':''));
    case 'line-grove':
      return line('下一棵 '+plants[s.next]+' · 横竖斜连三棵消除')+cells(i=>btn(i,plants[s.board[i]]||'·'));
    case 'wind-grid':
      return line('余 '+(10-turn)+' 段线 · 已供电 '+s.towns.filter(i=>s.wired.includes(i)).length+' 座')+
        cells(i=>btn(i,i===s.wired[0]?'🌀':s.towns.includes(i)?'🏠':s.wired.includes(i)?'⚡':'·',
          s.wired.includes(i)?'gold':near(n,i).some(j=>s.wired.includes(j))?'next':''));
    case 'hill-slide':
    case 'gravity-well':{
      const slide=slug==='hill-slide',h=slide?s.height:s.speed;
      return line('目标 '+s.target+' m · '+(slide?'摩擦系数 '+s.drag:'重力 '+s.gravity+' m/s²'))+
        trajectory(slide)+row(btn(0,'−')+'<b>'+(slide?'高度 '+h+' m':'速度 '+h+' m/s')+'</b>'+btn(1,'＋'))+
        (slide?'':row(btn(2,'↘')+'<b>仰角 '+s.angle+'°</b>'+btn(3,'↗')))+btn(4,slide?'出发':'投递','primary');
    }
    case 'mirror-ray': {
      const path=ray(s).path;
      return line('光从左边第 '+(s.entry+1)+' 行进入，送到右边第 '+(s.exit+1)+' 行')+
        cells(i=>{
          const body=s.board[i]===1?'╱':s.board[i]===2?'╲':i===n*s.entry?'→':i===n*s.exit+n-1?'💎':path.includes(i)?'●':'';
          const cls=path.includes(i)?'gold':i===n*s.exit+n-1?'next':'';
          return s.board[i]?btn(i,body,cls):'<span class="'+cls+'">'+body+'</span>';
        });
    }
    case 'balance-bay':
      return line('下一个砝码 '+s.weights.join(' → '))+
        '<div class="scale"><div style="rotate:'+Math.max(-12,Math.min(12,torque(s)))+'deg">'+s.board.map((v,i)=>btn(i,v||'＋',v?'gold':'')).join('')+'</div>▲</div>'+
        line('左右各 1～4 格 · '+(torque(s)?(torque(s)>0?'右':'左')+'侧多 '+Math.abs(torque(s)):'已平衡'));
    case 'orbit-window':
      return line('飞行 '+s.travel.toFixed(2)+' 秒 · 预判外圈卫星的位置')+
        '<div class="orbit"><div id="inner"><i>🚀</i></div><div id="outer"><i>🛰️</i></div></div>'+btn(0,'启程','primary');
    case 'star-foundry':
    case 'moss-chain':
      return line(slug==='moss-chain'?'相邻同级连线，点末端合成 · 已连 '+s.chain.length:'点击同级连通区，升级星砂')+
        cells(i=>btn(i,s.board[i],s.chain.includes(i)?'active':'shade'+s.board[i]%5));
    case 'fruit-stack':
      return line('下一个 '+fruits[(s.next-1)%8]+' · 点一列投放')+
        '<div class="boats fruit">'+s.stacks.map((b,i)=>btn(i,pillar(b,6,v=>fruits[(v-1)%8]),'','aria-label="果桶 '+(i+1)+'"')).join('')+'</div>';
    case 'ink-mix':{
      const swatch=(values,tag,hidden)=>'<div><div class="paint" style="background:rgb('+values.map(v=>v*51).join(',')+')"></div>'+tag+' '+(hidden?'':values.join(' · '))+'</div>';
      return row(swatch(s.target,'目标',stage>4)+swatch(s.paint,'当前',false))+line('每按一次加 1，达到 5 再按清零')+
        row(['红','绿','蓝'].map((v,i)=>btn(i,'＋'+v)).join(''))+btn(3,'交稿','primary');
    }
    case 'rune-bag':
      return line('交货 '+stuff[s.target]+' · 已完成 '+s.orders+' 份')+
        row(stuff.slice(0,3).map((v,i)=>btn(i,v+' ×'+s.bag[i])).join(''))+
        '<div class="recipes">'+recipes.map(([x,y],i)=>btn(i+3,stuff[x]+'+'+stuff[y]+' → '+stuff[i+3]+' ×'+s.bag[i+3],s.target===i+3?'gold':'',s.bag[x]&&s.bag[y]?'':'disabled')).join('')+'</div>';
  }
  return puzzle();
}

function puzzle() {
  const {n,stage}=s;
  switch(slug){
    case 'peak-view':{
      const actual=clues(n,s.board);
      const hint=i=>'<small class="'+(actual[i]===s.hints[i]?'met':s.turn?'off':'')+'">'+s.hints[i]+'</small>';
      return line('数字是连续色块长度 · 每段至少隔一格')+
        grid(n+1,'<small></small>'+range(n,i=>hint(n+i))+range(n,y=>hint(y)+range(n,x=>btn(y*n+x,'',s.board[y*n+x]?'active':'','aria-label="'+(y+1)+' 行 '+(x+1)+' 列"'))))+
        btn(98,'核对图案','primary');
    }
    case 'stargazer':
      return line('观测台 '+s.pieces.length+' / '+n+' · 避开同一行列与斜线')+
        grid(n,range(n*n,i=>btn(i,s.pieces.includes(i)?'🔭':'·',s.pieces.some(j=>clash(n,i,j))?'conflict':s.pieces.includes(i)?'gold':'')));
    case 'windmill':
      return line('点带 ↻ 的格子，旋转右下四格')+
        grid(3,s.board.map((v,i)=>btn(i,(v+1)+([0,1,3,4].includes(i)?' ↻':''),i===v?'owned':'',[0,1,3,4].includes(i)?'':'disabled')).join(''));
    case 'pocket-loop':
      return line('走过 '+s.path.length+' / '+(n*n-s.rocks.length)+' 格')+
        grid(n,range(n*n,i=>s.rocks.includes(i)?'<span class="rock">▲</span>':
          btn(i,s.path.at(-1)===i?'🐝':s.path.includes(i)?'🌼':'·',s.path.includes(i)?'gold':near(n,s.path.at(-1)).includes(i)?'next':'')))+btn(98,'撤回一步','minor');
    case 'shadow-code':
      return line('第 '+(s.turn+1)+' 次 · 实心位置也正确，空心仅颜色正确')+
        '<div class="history" role="log">'+s.history.map(h=>'<div>'+h.row.map(dot).join(' ')+'　● '+h.exact+'　○ '+h.near+'</div>').join('')+'</div>'+
        row(s.guess.map(dot).join(' ')+'○ '.repeat(s.secret.length-s.guess.length)+btn(98,'撤回','minor'))+
        row(range(4,i=>btn(i,dot(i))));
    case 'kite-step':
      return line(['顺风 · 同方向','旋转 · 顺时针 90°','逆风 · 反方向'][s.mode])+
        big(arrows[s.color])+row(range(4,i=>btn(i,arrows[i],'food')));
    case 'color-switch':
      return line(s.mode?'选择文字的意思':'选择文字的墨色')+big('<span style="color:'+colors[s.color]+'">'+names[s.word]+'</span>')+
        row(s.order.map((c,i)=>btn(i,dot(c))).join(''));
    case 'parcel-sort':{
      const pair=[['◀','▶'],['▲','▼'],['●','◎'],['▦','▤'],['◇','◆'],['⊙','⊕']][s.color+s.stage%3];
      return line('找出唯一不同的图案')+grid(n,range(n*n,i=>btn(i,pair[Number(i===s.odd)])));
    }
    case 'train-time':
    case 'wave-cut':
      return line(slug==='wave-cut'?'光点到达金色区域时起跳':'到站线为金色 · 逐列停车')+
        range(slug==='wave-cut'?1:3,i=>'<div class="track" style="--x:'+s.target+'%;--w:'+(slug==='wave-cut'?30-stage*1.1:7)+'%"><i id="runner'+i+'"></i></div>'+
        btn(i,slug==='wave-cut'?'起跳':'站台 '+(i+1),'primary',s.stops[i]!==null?'disabled':''));
  }
}
function motionPoint(slide,f) {
  if(slide) {
    const angle=Math.PI/4,h=s.height,v=Math.sqrt(2*9.8*h);
    const t1=v/(9.8*Math.sin(angle)),t2=v/(9.8*s.drag);
    const t=f*(t1+t2),u=Math.max(0,t-t1);
    return t<=t1?[38-h+h*(t/t1)**2,48-h+h*(t/t1)**2]:[38+v*u-4.9*s.drag*u*u,48];
  }
  const rad=s.angle*Math.PI/180;
  const t=f*2*s.speed*Math.sin(rad)/s.gravity;
  return [5+s.speed*Math.cos(rad)*t,48-s.speed*Math.sin(rad)*t+s.gravity*t*t/2];
}
function trajectory(slide) {
  const [x,y]=motionPoint(slide,0);
  const target=(slide?38:5)+s.target;
  // Keep the projectile, the landing point and the flag in view at extreme settings.
  const scale=Math.max(1,(motionPoint(slide,1)[0]+5)/125,(59-motionPoint(slide,.5)[1])/55);
  const width=125*scale,height=55*scale;
  const path=(slide?'M 2 12 L38 48 H':'M 0 48 H')+width;
  const preview=range(10,i=>{const [a,b]=motionPoint(slide,i/20);return '<circle cx="'+a+'" cy="'+b+'" r=".5"/>';});
  return '<svg class="course" viewBox="0 '+(55-height)+' '+width+' '+height+'"><path d="'+path+' V55 H0 Z" fill="var(--tint)"/>'+
    '<path d="'+path+'" fill="none" stroke="var(--ink)" stroke-width=".6"/>'+
    '<rect x="'+(target-5)+'" y="47" width="10" height="2" fill="#ed8043"/><path d="M'+target+' 46v-9l5 2 -5 2" stroke="#dd5143" fill="#dd5143"/>'+
    '<g fill="var(--main)">'+preview+'</g><circle id="ball" cx="'+x+'" cy="'+y+'" r="'+2.1*scale+'" fill="var(--ink)"/></svg>';
}

function intro(finished=false) {
  cancelAnimationFrame(raf);clearTimeout(peekTimer);
  root.className='intro';
  root.innerHTML=art()+'<div class="intro-copy"><small>'+(finished?'本局结算':game.category+' · '+['','轻松','进阶','挑战'][game.difficulty]+' · 约 '+game.minutes+' 分钟')+
    '</small><h1>'+(finished?s.score+' '+game.unit:title)+'</h1><p>'+(finished?title+' · '+(game.order==='asc'?'试试用更少的'+game.unit+'数过关。':'再挑战一次，刷新纪录。'):game.instructions)+'</p>'+
    '<button class="primary" id="play">'+(finished?'再来一局':'开始挑战')+'</button></div>';
}
function paint(){
  if(s.done){window.Youzuoji.finish(s.score,proof);intro(true);return;}
  const n=stageTotal[slug]||turnTotal[slug],step=stageTotal[slug]?s.stage:s.turn+1;
  const progress=(stageTotal[slug]?'第 '+step+' / '+n+' 关':'进度 '+step+' / '+n);
  const focused=document.activeElement?.dataset?.op;
  root.innerHTML='<header><b>'+icon+' '+title+'</b><span>'+progress+'</span><strong>'+s.score+' '+game.unit+'</strong></header>'+
    '<div class="meter"><div id="progress" style="width:'+(step/n*100)+'%"></div></div>'+
    '<section id="scene">'+scene()+'</section><footer id="status" role="status">'+(s.msg||game.description)+'</footer>';
  if(slug==='shadow-code')$('.history').scrollTop=$('.history').scrollHeight;
  if(focused&&document.querySelector(':focus-visible')===null && keysActive)root.querySelector('[data-op="'+focused+'"]')?.focus({preventScroll:true});
  if(slug==='orchard-pairs'&&s.stage!==lastStage){
    lastStage=s.stage;clearTimeout(peekTimer);
    peekTimer=setTimeout(()=>{if(!s.done&&s.preview){s.preview=false;paint();}},3400-450*s.stage);
  }
  if(timed){cancelAnimationFrame(raf);raf=requestAnimationFrame(tick);}
}
let keysActive=false;
function tick(){
  const t=Math.floor(performance.now()-start);
  if(s.done||busy)return;
  if(quiz){
    if(t-s.since>=limit(s))return input(99);
    $('#progress').style.width=(100-100*(t-s.since)/limit(s))+'%';
  }else if(slug==='orbit-window'){
    const [a,b]=orbit(s,t);
    $('#inner').style.rotate=a+'rad';
    $('#outer').style.rotate=(b-s.rate*s.travel)+'rad';
  }else {
    for(let i=0;i<(slug==='train-time'?3:1);i++)
      $('#runner'+i).style.left=(s.stops[i]??track(s,t,i))+'%';
  }
  raf=requestAnimationFrame(tick);
}
function input(p) {
  if(busy||!s||s.done)return;
  const t=timed?Math.floor(performance.now()-start):0;
  const commit=()=>{
    busy=false;
    if(!play(s,p,t)){
      $('#status').textContent='这里暂时不能操作，换一个位置试试。';
      return;
    }
    proof.steps.push(timed?t*100+p:p);
    paint();
  };
  if(p===4&&['gravity-well','hill-slide'].includes(slug)){
    const ball=$('#ball'),begin=performance.now();busy=true;
    function fly(){
      const f=Math.min(1,(performance.now()-begin)/880);
      const [x,y]=motionPoint(slug==='hill-slide',f);
      ball.setAttribute('cx',x);ball.setAttribute('cy',y);
      if(f<1)raf=requestAnimationFrame(fly);
      else setTimeout(commit,250);
    }
    fly();
  }else commit();
}
root.addEventListener('pointerdown',()=>{keysActive=false;});
root.addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b)return;
  if(b.id==='play'){
    proof={seed:seed(),steps:[]};
    s=newRound(slug,proof.seed);start=performance.now();lastStage=0;
    root.className='round';
    window.Youzuoji.start();paint();return;
  }
  if(b.hasAttribute('data-op'))input(Number(b.dataset.op));
});
window.addEventListener('keydown',e=>{
  keysActive=true;
  if(!s||s.done||e.repeat||e.altKey||e.ctrlKey)return;
  const i=['ArrowUp','ArrowRight','ArrowDown','ArrowLeft'].indexOf(e.key);
  if(i!==-1&&['tide-beacon','silk-road','pocket-loop','kite-step'].includes(slug)){
    e.preventDefault();input(slug==='kite-step'?i:(s.pos??s.path.at(-1))+[-s.n,1,s.n,-1][i]);
  }else if(e.key===' '&&['wave-cut','orbit-window'].includes(slug)){
    e.preventDefault();input(0);
  }
});
intro();
window.Youzuoji.ready();
