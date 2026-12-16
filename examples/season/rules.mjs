// DOM-free game logic shared by the sandbox and the server replay.
const range=(n,fn)=>Array.from({length:n},(_,i)=>fn(i));
const fill=(n,x=0)=>Array(n).fill(x);
function roll(s,n) {
  s.rng=(Math.imul(1664525,s.rng)+1013904223)>>>0;
  return Math.floor(s.rng/4294967296*n);
}
const one=(s,items)=>items[roll(s,items.length)];
function mix(s,list) {
  const a=list.slice();
  for(let i=a.length-1;i>0;i--) {
    const j=roll(s,i+1);
    [a[i],a[j]]=[a[j],a[i]];
  }
  return a;
}
const ids=n=>range(n,i=>i);
export function near(n,i) {
  return [i-n,i+n,i%n?i-1:-1,i%n<n-1?i+1:-1].filter(j=>j>=0&&j<n*n);
}
export function area(n,i,can) {
  const q=[i];
  for(const p of q)for(const j of near(n,p))if(can(j)&&!q.includes(j))q.push(j);
  return q;
}
function level(s,count,bonus=0) {
  s.score+=bonus;
  if(s.stage===count){s.done=true;return;}
  s.stage++;
  s.turn=0;
  s.since=s.time;
  games[s.slug].setup(s);
}
function turn(s,count) {
  if(++s.turn>=count)s.done=true;
}
const games={};
function game(slug,setup,move) {games[slug]={setup,move};}
export function newRound(slug,seed) {
  const s={slug,rng:seed,stage:1,score:0,turn:0,done:false,since:0,time:0,steps:0,msg:''};
  games[slug].setup(s);
  return s;
}
export function play(s,p,time=0) {
  if(s.done||!Number.isInteger(p)||p<0||p>99||!Number.isSafeInteger(time)||time<s.time)return false;
  const lastTime=s.time,lastMsg=s.msg;
  s.time=time;s.msg='';
  if(games[s.slug].move(s,p)===false) {s.time=lastTime;s.msg=lastMsg;return false;}
  s.steps++;
  return true;
}
export const realtime=['orbit-window','kite-step','wave-cut','color-switch','parcel-sort','train-time'];
export function replay(slug,proof,elapsed) {
  if(!proof||!Number.isSafeInteger(proof.seed)||proof.seed<1||proof.seed>4294967295||
    !Array.isArray(proof.steps)||!proof.steps.length||proof.steps.length>2400||!Object.hasOwn(games,slug))return null;
  const s=newRound(slug,proof.seed);
  const timed=realtime.includes(slug);
  for(const key of proof.steps) {
    if(!Number.isSafeInteger(key)||key<0||key>360000099)return null;
    const t=timed?Math.floor(key/100):0;
    if(t>elapsed||!play(s,timed?key%100:key,t))return null;
  }
  return s.done && Number.isSafeInteger(s.score) && s.score>=0?s.score:null;
}

game('tide-beacon',s=>{
  const n=s.n=s.stage+3,goal=n*n-1;
  s.pos=0;s.rocks=[];s.path=[0];
  const cells=mix(s,ids(goal-1).map(i=>i+1));
  for(const cell of cells){
    if(s.rocks.length>=Math.floor(n*n*.23))break;
    const reach=area(n,0,i=>i!==cell&&!s.rocks.includes(i));
    if(reach.length===n*n-s.rocks.length-1)s.rocks.push(cell);
  }
  s.keys=cells.filter(i=>!s.rocks.includes(i)).slice(-s.stage);
},(s,p)=>{
  if(!near(s.n,s.pos).includes(p)||s.rocks.includes(p))return false;
  s.pos=p;s.path.push(p);s.score++;
  s.keys=s.keys.filter(i=>i!==p);
  if(p===s.n*s.n-1) {
    if(!s.keys.length)level(s,5);
    else s.msg='还要收集 '+s.keys.length+' 个信标';
  }
});

game('orchard-pairs',s=>{
  s.size=s.stage===3?3:2;
  s.cards=mix(s,range([0,8,16,18][s.stage],i=>Math.floor(i/s.size)));
  s.up=[];s.matched=[];s.preview=true;
},(s,p)=>{
  if(p>=s.cards.length||s.matched.includes(p))return false;
  if(s.up.length===s.size)s.up=[];
  if(s.up.includes(p))return false;
  s.preview=false;s.up.push(p);s.turn++;
  if(s.up.length===s.size) {
    if(!s.up.every(i=>s.cards[i]===s.cards[p])) {s.msg='点下一张继续';return;}
    s.matched.push(...s.up);s.up=[];
    if(s.matched.length===s.cards.length)level(s,3,Math.max(20,300-(s.turn-s.cards.length)*5));
  }
});

game('paper-bridge',s=>{
  s.n=s.stage===1?3:5;s.pos=Math.floor(s.n/2);s.score+=15;
  s.rows=range(4+s.stage*2,()=>range(s.n,i=>i%2===0&&s.stage>=2&&roll(s,6)===0?'×':
    one(s,['+3','+6','+9','−4','−7',s.stage===3?'−15':'+1','×2'])));
},(s,p)=>{
  const op=s.rows[s.turn][p];
  if(!op||op==='×'||Math.abs(p-s.pos)>1)return false;
  s.pos=p;
  s.score=op==='×2'?s.score*2:Math.max(0,s.score+Number(op.replace('−','-')));
  if(++s.turn===s.rows.length)level(s,3);
});

// A reverse move leaves the source empty or topped by the same color, so the shuffle is solvable.
game('prism-dock',s=>{
  const colors=2+s.stage,cap=s.cap=s.stage===3?4:3;
  const boats=range(colors,i=>fill(cap,i+1)).concat([[],[]]);
  for(let k=0;k<25*s.stage;k++){
    const from=ids(boats.length).filter(i=>boats[i].length&&(boats[i].length===1||boats[i].at(-1)===boats[i].at(-2)));
    if(!from.length)break;
    const a=one(s,from),dest=ids(boats.length).filter(i=>i!==a&&boats[i].length<cap);
    const different=dest.filter(i=>boats[i].length&&boats[i].at(-1)!==boats[a].at(-1));
    if(!dest.length)break;
    boats[one(s,different.length?different:dest)].push(boats[a].pop());
  }
  if(boats.every(b=>!b.length||b.length===cap&&new Set(b).size===1)){
    const [a,b]=boats.filter(b=>b.length);
    const x=a.pop();a.push(b.pop());b.push(x);
  }
  s.original=boats;s.boats=boats.map(b=>b.slice());s.sel=-1;
},(s,p)=>{
  if(p===98){s.boats=s.original.map(b=>b.slice());s.sel=-1;s.score++;return;}
  const b=s.boats[p];if(!b)return false;
  if(s.sel<0){if(!b.length)return false;s.sel=p;return;}
  if(s.sel===p){s.sel=-1;return;}
  const a=s.boats[s.sel];s.sel=-1;
  if(b.length>=s.cap||b.length&&b.at(-1)!==a.at(-1)){s.msg='请选择空船或顶端同色的船';return;}
  b.push(a.pop());s.score++;
  if(s.boats.every(v=>!v.length||v.length===s.cap&&new Set(v).size===1))level(s,3);
});

game('tea-stall',s=>{s.score=60;s.stock=7;s.crowd=10;},(s,p)=>{
  if(p>3)return false;
  const price=3+p;
  const sold=Math.min(s.stock,Math.max(0,s.crowd-2*p+roll(s,3)-1));
  const net=sold*price-s.stock*2;
  s.score=Math.max(0,s.score+net);
  s.msg='卖出 '+sold+' 杯，净赚 '+net+' 枚';
  s.stock=Math.max(4,Math.min(12,sold===s.stock?s.stock+1:s.stock-1));
  s.crowd=5+roll(s,11);turn(s,10);
});

game('green-roof',s=>{s.n=4;s.board=fill(16);},(s,p)=>{
  if(p>=16)return false;
  if(s.board[p]===3) {
    const harvest=area(4,p,i=>s.board[i]===3);
    s.score+=harvest.length*(4+harvest.length);
    for(const i of harvest)s.board[i]=0;
  } else s.board[p]++;
  turn(s,24);
  if(!(s.turn%3))s.board=s.board.map(v=>v>0?Math.min(3,v+1):0);
});

const prices=s=>range(3,i=>5+i*6+roll(s,10+i*4));
game('night-market',s=>{s.stock=[0,0,0];s.score=36;s.prices=prices(s);},(s,p)=>{
  if(p<3){
    if(s.stock.reduce((a,b)=>a+b)===4||s.score<s.prices[p])return false;
    s.stock[p]++;s.score-=s.prices[p];
  }else if(p<6){
    if(!s.stock[p-3])return false;
    s.stock[p-3]--;s.score+=s.prices[p-3];
  }else if(p!==6)return false;
  turn(s,16);
  if(s.done)s.stock.forEach((v,i)=>{s.score+=v*s.prices[i];});
  else s.prices=prices(s);
});

function recipe(s) {s.order=range(3+Math.floor(s.turn/4),()=>roll(s,5));s.pos=0;}
game('bao-kitchen',recipe,(s,p)=>{
  if(p>4)return false;
  if(s.order[s.pos]!==p){s.score=Math.max(0,s.score-2);s.pos=0;s.msg='配错啦，重新配这份';return;}
  if(++s.pos===s.order.length){s.score+=s.pos*4;turn(s,12);recipe(s);}
});

function guest(s){s.want=roll(s,3);s.nights=1+roll(s,4);}
game('inn-lights',s=>{s.rooms=fill(4);s.streak=0;guest(s);},(s,p)=>{
  if(p>4||s.rooms[p])return false;
  if(p<4){
    s.rooms[p]=s.nights;
    const bonus=p%3===s.want?5:0;
    s.score+=bonus+Math.min(++s.streak,4);
  }else s.streak=0;
  s.score+=s.rooms.filter(Boolean).length*3;
  s.rooms=s.rooms.map(n=>Math.max(0,n-1));turn(s,16);guest(s);
});

game('coral-front',s=>{
  s.n=4+s.stage;s.board=range(s.n*s.n,()=>roll(s,s.stage+2));s.board[1]=(s.board[0]+1)%(s.stage+2);
},(s,p)=>{
  if(p>=s.stage+2||p===s.board[0])return false;
  for(const i of area(s.n,0,j=>s.board[j]===s.board[0]))s.board[i]=p;
  s.turn++;
  if(s.board.every(x=>x===p))level(s,3,Math.max(5,200-8*s.turn));
});

game('silk-road',s=>{
  s.pos=0;s.n=4+s.stage;s.water=2*s.n+4;
  s.board=range(s.n*s.n,i=>i===0||i===s.n*s.n-1?0:
    i<s.n||i%s.n===s.n-1?1+roll(s,3):one(s,[-1,-2,1,2,4,8]));
},(s,p)=>{
  if(!near(s.n,s.pos).includes(p))return false;
  s.pos=p;
  const v=s.board[p];s.board[p]=0;
  s.water+=v===-1?4:v===-2?-3:-1;
  s.score+=Math.max(0,v);
  if(p===s.n*s.n-1)level(s,3,20+Math.max(0,s.water));
  else if(s.water<=0)level(s,3);
});

function foxBoard(s){
  s.fox=24;s.n=7;
  s.walls=mix(s,ids(49).filter(i=>i!==24)).slice(0,14-3*s.stage);
}
game('fox-circle',s=>{s.lives=3;foxBoard(s);},(s,p)=>{
  if(p>=49||s.walls.includes(p)||p===s.fox)return false;
  s.walls.push(p);s.turn++;
  const q=[s.fox],path=new Map([[s.fox,s.fox]]);
  for(const cell of q){
    if(cell<7||cell>=42||cell%7===0||cell%7===6) {
      s.fox=path.get(cell);
      if(s.fox===cell){
        if(--s.lives===0)level(s,3);
        else {foxBoard(s);s.turn=0;s.msg='小狐溜走了，换个方向试试';}
      }
      return;
    }
    for(const i of near(7,cell))if(!s.walls.includes(i)&&!path.has(i)) {
      q.push(i);path.set(i,cell===s.fox?i:path.get(cell));
    }
  }
  s.msg='围住了！';
  level(s,3,Math.max(25,120-s.turn*5)+s.lives*20);
});

game('line-grove',s=>{s.n=5;s.board=fill(25);s.next=1+roll(s,3);},(s,p)=>{
  if(p>=25||s.board[p])return false;
  s.board[p]=s.next;
  const remove=new Set();
  for(const [dx,dy] of [[1,0],[0,1],[1,1],[1,-1]]){
    const line=[p];
    for(const d of [-1,1]){
      let x=p%5+d*dx,y=Math.floor(p/5)+d*dy;
      while(x>=0&&x<5&&y>=0&&y<5&&s.board[y*5+x]===s.next){
        line.push(y*5+x);x+=d*dx;y+=d*dy;
      }
    }
    if(line.length>=3)line.forEach(i=>remove.add(i));
  }
  for(const i of remove)s.board[i]=0;
  s.score+=remove.size**2;s.next=1+roll(s,3);turn(s,30);
  if(!s.board.includes(0))s.done=true;
});

game('wind-grid',s=>{
  s.n=s.stage+4;const n=s.n**2,center=Math.floor(n/2);
  s.wired=[center];s.towns=mix(s,ids(n).filter(i=>i!==center)).slice(0,8);
},(s,p)=>{
  if(p>=s.n**2||s.wired.includes(p)||!near(s.n,p).some(i=>s.wired.includes(i)))return false;
  s.wired.push(p);
  s.score+=s.towns.filter(i=>s.wired.includes(i)).length;
  if(++s.turn===10)level(s,3);
});

export function distance(s) {
  if(s.slug==='hill-slide')return s.height/s.drag;
  return s.speed**2*Math.sin(s.angle*Math.PI/90)/s.gravity;
}
function launch(s) {
  s.gravity=one(s,[6,8,10,12]);s.angle=40;s.speed=21;
  s.height=12;s.drag=one(s,[.2,.25,.3,.4]);
  s.target=20+roll(s,58);
}
function toss(s,p){
  const slide=s.slug==='hill-slide';
  if(p===0||p===1){
    const key=slide?'height':'speed';
    s[key]=Math.max(4,Math.min(36,s[key]+(p?1:-1)));
  }else if(!slide && (p===2||p===3))s.angle=Math.max(15,Math.min(75,s.angle+(p===2?-5:5)));
  else if(p===4){
    const delta=Math.abs(distance(s)-s.target);
    s.score+=Math.max(0,100-Math.round(delta*9));
    s.msg='上次偏差 '+delta.toFixed(1)+' 米';turn(s,8);launch(s);
  }else return false;
}
game('gravity-well',launch,toss);
game('hill-slide',launch,toss);

export function ray(s) {
  const path=[],seen=new Set();
  let x=0,y=s.entry,dx=1,dy=0;
  while(x>=0&&x<s.n&&y>=0&&y<s.n){
    const i=y*s.n+x,k=i+':'+dx+':'+dy;
    if(seen.has(k))break;
    seen.add(k);path.push(i);
    if(s.board[i]===1)[dx,dy]=[-dy,-dx];
    else if(s.board[i]===2)[dx,dy]=[dy,dx];
    x+=dx;y+=dy;
  }
  return {path,hit:x===s.n&&y===s.exit,x,y};
}
game('mirror-ray',s=>{
  const n=s.n=5+Math.floor(s.stage/2);
  s.entry=roll(s,n);s.board=fill(n*n);
  const used=new Set(),mirrors=[];
  let y=s.entry;
  for(let x=0;x<2+2*Math.floor(s.stage/2);x+=2){
    const v=one(s,ids(n).filter(i=>i!==y));
    for(let k=Math.min(y,v);k<=Math.max(y,v);k++)used.add(k*n+x);
    mirrors.push(y*n+x,v*n+x);
    s.board[y*n+x]=v>y?2:1;s.board[v*n+x]=v>y?2:1;
    y=v;used.add(y*n+x+1);
  }
  s.exit=y;
  for(let x=2+2*Math.floor(s.stage/2);x<n;x++)used.add(y*n+x);
  for(const i of mix(s,ids(n*n).filter(i=>!used.has(i))).slice(0,2*s.stage))s.board[i]=1+roll(s,2);
  const original=s.board.slice();
  for(let k=0;k<8;k++) {
    s.board=original.slice();
    for(const i of mix(s,mirrors).slice(0,s.stage))s.board[i]=3-s.board[i];
    if(!ray(s).hit)break;
  }
  if(ray(s).hit){
    for(const i of ids(n*n))if(s.board[i]){
      s.board[i]=3-s.board[i];if(!ray(s).hit)break;s.board[i]=3-s.board[i];
    }
  }
},(s,p)=>{
  if(!s.board[p])return false;
  s.board[p]=3-s.board[p];s.turn++;
  if(ray(s).hit)level(s,5,Math.max(10,120-5*s.turn));
});

export const torque=s=>s.board.reduce((a,b,i)=>a+b*(i<4?i-4:i-3),0);
game('balance-bay',s=>{
  s.board=fill(8);s.weights=range(3+Math.floor(s.stage/2),()=>1+roll(s,5));
},(s,p)=>{
  if(p>=8||s.board[p])return false;
  s.board[p]=s.weights.shift();
  if(!s.weights.length){const d=Math.abs(torque(s));s.msg='上轮力矩差 '+d;level(s,5,Math.max(0,100-d*7));}
});

export function orbit(s,t) {
  const seconds=(t-s.since)/1000;
  return [s.phase+seconds*1.6,(seconds+s.travel)*s.rate];
}
game('orbit-window',s=>{
  s.phase=roll(s,628)/100;s.travel=.45+s.stage*.08;
  s.rate=(s.stage%2?-1:1)*(.42+s.stage*.06);
},(s,p)=>{
  if(p!==0||s.time-s.since<200)return false;
  const [a,b]=orbit(s,s.time);
  const delta=Math.acos(Math.cos(a-b)),pts=Math.max(0,100-Math.round(delta*85));
  s.msg='上次交会 +'+pts;level(s,8,pts);
});

function field(s) {
  s.n=5;s.board=range(25,()=>1+roll(s,3));s.board[1]=s.board[0];s.chain=[];
}
function refill(s) {
  for(let x=0;x<5;x++){
    const col=range(5,y=>s.board[y*5+x]).filter(Boolean);
    while(col.length<5)col.unshift(1+roll(s,3));
    col.forEach((v,y)=>{s.board[y*5+x]=v;});
  }
  if(!s.board.some((v,i)=>near(5,i).some(j=>s.board[j]===v)))s.done=true;
}
game('star-foundry',field,(s,p)=>{
  if(p>=25)return false;
  const group=area(5,p,i=>s.board[i]===s.board[p]);
  if(group.length<2)return false;
  const v=s.board[p];
  s.score+=group.length**2*v;
  group.forEach(i=>s.board[i]=0);s.board[p]=v+1;
  refill(s);turn(s,25);
});
game('fruit-stack',s=>{s.stacks=range(5,()=>[]);s.next=1;},(s,p)=>{
  const col=s.stacks[p];
  if(!col||col.length>=6&&col.at(-1)!==s.next)return false;
  let v=s.next,combo=0;
  while(col.at(-1)===v){col.pop();v++;s.score+=(++combo)*v*3;}
  col.push(v);
  s.next=1+roll(s,3);turn(s,35);
  if(s.stacks.every(c=>c.length>=6&&c.at(-1)!==s.next))s.done=true;
  if(combo)s.msg=combo+' 连锁！';
});

game('moss-chain',field,(s,p)=>{
  if(p>=25)return false;
  const a=s.chain,prev=a.at(-1);
  if(prev===p){
    if(a.length>1){
      const v=s.board[p];
      s.score+=v*a.length**2;
      a.forEach(i=>s.board[i]=0);
      s.board[p]=v+Math.floor(Math.log2(a.length));
      refill(s);turn(s,12);
    }
    s.chain=[];
  }else if(!a.length)a.push(p);
  else if(a.includes(p))a.splice(a.indexOf(p)+1);
  else if(near(5,prev).includes(p)&&s.board[prev]===s.board[p])a.push(p);
  else s.chain=[p];
});

game('ink-mix',s=>{s.paint=[0,0,0];s.target=range(3,()=>1+roll(s,5));},(s,p)=>{
  if(p<3)s.paint[p]=(s.paint[p]+1)%6;
  else if(p===3){
    const error=s.target.reduce((sum,v,i)=>sum+Math.abs(v-s.paint[i]),0);
    const pts=Math.max(0,100-error*15);
    s.msg='上幅 +'+pts+' 分';level(s,8,pts);
  }else return false;
});
export const recipes=[[0,1],[1,2],[2,0],[3,4],[4,5],[5,3]];
game('rune-bag',s=>{s.bag=fill(9);s.target=3+roll(s,3);s.orders=0;},(s,p)=>{
  if(p>8)return false;
  if(p>=3){
    const [x,y]=recipes[p-3];
    if(!s.bag[x]||!s.bag[y])return false;
    s.bag[x]--;s.bag[y]--;
  }
  s.bag[p]++;
  if(s.bag[s.target]){
    s.bag[s.target]--;s.score+=s.target>=6?35:12;
    s.target=3+roll(s,++s.orders<2?3:6);
  }
  turn(s,40);
});

export function clues(n,board) {
  const line=arr=>arr.join('').split('0').map(v=>v.length).filter(Boolean).join(' ')||'0';
  return ids(n*2).map(i=>line(range(n,j=>board[i<n?i*n+j:j*n+i-n])));
}
game('peak-view',s=>{
  const n=s.n=s.stage+3;
  s.hints=clues(n,range(n*n,i=>(i===0||i===n*n-1)?1:roll(s,2)));
  s.board=fill(n*n);
},(s,p)=>{
  if(p===98){
    if(clues(s.n,s.board).every((v,i)=>v===s.hints[i]))level(s,3,Math.max(10,120-10*s.turn));
    else {s.turn++;s.msg='再检查一下标红的行列';}
  }else if(p<s.board.length)s.board[p]=1-s.board[p];
  else return false;
});

export function clash(n,i,j) {
  const x=i%n-j%n,y=Math.floor(i/n)-Math.floor(j/n);
  return i!==j && (!x||!y||Math.abs(x)===Math.abs(y));
}
game('stargazer',s=>{s.n=3+s.stage;s.pieces=[];},(s,p)=>{
  if(p>=s.n*s.n)return false;
  if(s.pieces.includes(p))s.pieces=s.pieces.filter(i=>i!==p);
  else s.pieces.push(p);
  s.turn++;
  if(s.pieces.length===s.n&&!s.pieces.some(i=>s.pieces.some(j=>clash(s.n,i,j))))
    level(s,4,Math.max(10,130-s.turn*2));
});

function rotate(board,i) {
  const [a,b,c,d]=[i,i+1,i+4,i+3];
  [board[a],board[b],board[c],board[d]]=[board[d],board[a],board[b],board[c]];
}
game('windmill',s=>{
  s.board=ids(9);
  const q=mix(s,[0,1,3,4]).slice(0,s.stage+1);
  q.forEach(i=>{for(let j=0;j<3;j++)rotate(s.board,i);});
},(s,p)=>{
  if(![0,1,3,4].includes(p))return false;
  rotate(s.board,p);s.turn++;
  if(s.board.every((v,i)=>v===i))level(s,3,Math.max(10,100-s.turn*3));
});

// Seed the puzzle from a valid simple path, then hide its internal order.
game('pocket-loop',s=>{
  const n=s.n=3+s.stage;
  let best=[]; // Long paths make the last boards more constrained.
  for(let i=0;i<24;i++){
    const q=[roll(s,n*n)];
    for(;;){
      const next=near(n,q.at(-1)).filter(p=>!q.includes(p));
      if(!next.length)break;
      q.push(one(s,next));
    }
    if(q.length>best.length)best=q;
  }
  s.path=[best[0]];s.rocks=ids(n*n).filter(i=>!best.includes(i));
},(s,p)=>{
  if(p===98&&s.path.length>1){s.path.pop();s.turn++;return;}
  if(!near(s.n,s.path.at(-1)).includes(p)||s.rocks.includes(p)||s.path.includes(p))return false;
  s.path.push(p);
  if(s.path.length+s.rocks.length===s.n*s.n)level(s,4,Math.max(10,150-4*s.turn));
});

game('shadow-code',s=>{
  s.secret=range(2+s.stage,()=>roll(s,4));s.history=[];s.guess=[];
},(s,p)=>{
  if(p===98&&s.guess.length){s.guess.pop();return;}
  if(p>=4)return false;
  s.guess.push(p);
  if(s.guess.length===s.secret.length){
    const exact=s.guess.filter((x,i)=>x===s.secret[i]).length;
    const matches=ids(4).reduce((sum,x)=>sum+Math.min(s.guess.filter(i=>x===i).length,s.secret.filter(i=>x===i).length),0);
    s.history.push({row:s.guess,exact,near:matches-exact});s.guess=[];s.turn++;
    if(exact===s.secret.length)level(s,3,(9-s.turn)*20);
    else if(s.turn===8)level(s,3);
  }
});

export function limit(s){
  return (s.slug==='parcel-sort'?3600:3300)-Math.floor((s.stage-1)/6)*500;
}
function timedSetup(s) {
  s.streak??=0;s.order=s.stage>16?mix(s,[0,1,2,3]):ids(4);
  s.color=roll(s,4);s.word=(s.color+1+roll(s,3))%4;
  s.mode=s.stage<=8?0:s.slug==='kite-step'&&s.stage>16?1:2;
  if(s.slug==='color-switch')s.mode=s.stage<=8?0:roll(s,2);
  s.n=3+Math.floor((s.stage-1)/6);s.odd=roll(s,s.n*s.n);
}
function timedMove(s,p){
  const elapsed=s.time-s.since,parcel=s.slug==='parcel-sort',color=s.slug==='color-switch';
  if(p===99?elapsed<limit(s):p>=(parcel?s.n*s.n:4))return false;
  const answer=parcel?s.odd:color?s.order.indexOf(s.mode?s.word:s.color):(s.mode+s.color)%4;
  const ok=p===answer&&elapsed<=limit(s);
  s.streak=ok?s.streak+1:0;
  const pts=ok?Math.floor(80*(1-elapsed/limit(s)))+20+Math.min(s.streak,8)*5:0;
  s.msg=ok?'命中 +'+pts:elapsed>=limit(s)?'时间到':'看清提示再选';
  level(s,parcel?18:24,pts);
}
for(const slug of ['kite-step','color-switch','parcel-sort'])game(slug,timedSetup,timedMove);

export function track(s,t,i=0) {
  const period=s.slug==='train-time'?1950-i*337-60*s.stage:1460-s.stage*56;
  return 50+48*Math.sin((t-s.since)*Math.PI*2/period+s.phase+i);
}
function motionSetup(s){
  s.phase=roll(s,620)/100;s.target=20+roll(s,60);s.stops=[null,null,null];s.streak??=0;
}
game('wave-cut',motionSetup,(s,p)=>{
  if(p!==0||s.time-s.since<120)return false;
  const d=Math.abs(track(s,s.time)-s.target);
  s.streak=d<=15-s.stage*.55?s.streak+1:0;
  const pts=s.streak?100-Math.round(d*5)+s.streak*3:0;
  s.msg=s.streak?'连击 '+s.streak+' · +'+pts:'错过了，再来';
  level(s,15,pts);
});
game('train-time',motionSetup,(s,p)=>{
  if(p>2||s.stops[p]!==null||s.time-s.since<150)return false;
  s.stops[p]=track(s,s.time,p);
  s.score+=Math.max(0,100-Math.round(Math.abs(s.stops[p]-s.target)*4));
  if(s.stops.every(x=>x!==null))level(s,6);
});
