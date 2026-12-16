// Development-only authoring tool. Build the maze, then prove the delivery and seals are reachable.
import {board,initial,step,trace,take} from '../examples/originals/echo-express/engine.mjs';
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const adjacent=(p,w)=>[p-w,p+1,p+w,p-1];
export function generate(index,seed){
  const stage=Math.floor(index/12),k=index%12;
  let rng=seed;
  const roll=n=>Math.floor(((rng=(Math.imul(1664525,rng)+1013904223)>>>0)/4294967296)*n);
  const pick=a=>a[roll(a.length)];
  const w=stage>=2||k>=8?13:11,h=stage>=1||k>=6?9:7;
  const field=Array(w*h).fill('#'),start=1+w*(1+roll((h-1)/2)*2);
  field[start]='.';
  const stack=[start];
  while(stack.length){
    const i=stack.at(-1);
    const list=[-w,1,w,-1].filter(d=>{
      const p=i+2*d;
      return p>=w&&p<field.length-w&&Math.abs(p%w-i%w)<=2&&field[p]==='#';
    });
    if(!list.length){stack.pop();continue;}
    const d=pick(list);
    field[i+d]=field[i+2*d]='.';stack.push(i+2*d);
  }
  const reach=(origin,block=-1)=>{
    const q=[origin],paths=new Map([[origin,[origin]]]);
    for(const i of q)for(const p of adjacent(i,w)){
      if(p===block||field[p]==='#'||paths.has(p))continue;
      paths.set(p,[...paths.get(i),p]);q.push(p);
    }
    return {q,paths};
  };
  const {q,paths}=reach(start);
  const end=pick(q.slice(-5)),main=paths.get(end);
  const count=stage===0?(k<5?1:2):stage===1?(k<4?1:2):stage===2?2:stage===3?(k<5?2:3):3;
  if(main.length<(count+1)*5)return;
  const rooms=Array(count+1).fill(null).map(()=>[]);
  const gates=[];
  for(let n=1;n<=count;n++){
    const pos=Math.floor(main.length*n/(count+1))+roll(3)-1;
    const g=main[pos];
    gates.push(g);
    field[g]='ABC'[n-1];
  }
  field[start]='S';field[end]='E';
  for(const i of q)if(field[i]==='.')rooms[paths.get(i).filter(j=>gates.includes(j)).length].push(i);
  for(let n=0;n<count;n++){
    const room=rooms[n],initialPoint=n?gates[n-1]:start;
    const options=room.filter(i=>!adjacent(i,w).includes(gates[n])&&!adjacent(i,w).includes(initialPoint));
    if(!options.length)return;
    const plate=pick(options.filter(p=>!main.includes(p)).length?options.filter(p=>!main.includes(p)):options);
    field[plate]='abc'[n];
  }
  // Add loops only within a zone, preserving the ordered bridge cuts.
  const zone=i=>paths.get(i).filter(j=>gates.includes(j)).length;
  for(let j=0;j<20;j++){
    const i=1+roll(w-2)+(1+roll(h-2))*w;
    const around=adjacent(i,w).filter(p=>paths.has(p));
    if(field[i]==='#'&&around.length>=2&&around.every(p=>!gates.includes(p)&&zone(p)===zone(around[0]))){
      field[i]='.';
    }
  }
  const place=(c,list)=>{
    const available=list.filter(i=>field[i]==='.');
    if(!available.length)return false;
    field[pick(available)]=c;return true;
  };
  if(!place('*',rooms[count]))return;
  if(stage>0||k>4)place('*',rooms[0]);
  if(stage>=3)place('*',rooms[1]);
  if(k%3===2||stage>=3)place('+',rooms[0]);
  if(stage>=1){
    let n=0;
    for(let i=2;i<main.length-2;i++)if(field[main[i]]==='.'&&field[main[i+1]]==='.'&&roll(3)===0&&n<stage+1){
      field[main[i]]='^>v<'[adjacent(main[i],w).indexOf(main[i+1])];n++;
    }
    if(!n)return;
  }
  if(stage>=2&&!place('=',main))return;
  if(stage>=3){
    if(!place('~',main))return;
    place('~',main);
  }
  if(stage===4){
    if(!place('!',main.slice(1,main.indexOf(gates[1]))))return;
    place('!',main);
    const room=rooms.find(r=>r.filter(i=>field[i]==='.').length>4);
    if(room){place('x',room);place('x',room);}
  }
  return Array.from({length:h},(_,y)=>field.slice(w*y,w*y+w).join(''));
}

// The search only needs one witness per level. Other routes can save echoes with a capacitor.
export function solve(b) {
  const ghosts=[],lines=[];
  for(const target of [...b.plates,b.end]){
    const q=[{s:initial(b),path:''}],seen=new Set();
    let line;
    const until=Math.max(0,...ghosts.map(g=>g.length));
    for(const {s,path} of q){
      if(target===b.end?s.won:s.p===target){line=path;break;}
      if(s.t>=95)continue;
      const key=[s.p,s.bag,s.latched,Number(s.charge),Math.min(s.t,until),s.clock%10].join();
      if(seen.has(key))continue;
      seen.add(key);
      for(const key of 'URDL.'){
        const next=step(b,s,ghosts,key);
        if(next&&(key==='.'||next.p!==s.p))q.push({s:next,path:path+key});
      }
    }
    if(!line)return null;
    lines.push(line);ghosts.push(trace(b,ghosts,line).track);
  }
  const run=lines.join('/');
  return take(b,run)?run:null;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const layouts=[
    ['###########','#..a#..*..#','#.###.###.#','#S..A...#E#','#.###.#...#','#...#...#.#','###########'],
    ['###########','#....#...E#','#.##.#.##.#','#.#a.#.*#.#','#.#.##..#.#','#S...A..#.#','###########'],
    ['###########','#a...#..*E#','#.##.#.####','#..#.A....#','##.#.####.#','#S.+.#....#','###########']
  ];
  for(let i=layouts.length;i<60;i++){
    for(let j=0;j<1200;j++){
      const rows=generate(i,19081+i*17021+j*113);
      if(!rows)continue;
      const line=solve(board(rows));
      if(line && line.length<300){layouts.push(rows);break;}
    }
    if(layouts.length<=i)throw Error('No maze '+i);
  }
  for(const rows of layouts)if(!solve(board(rows)))throw Error('Unsolvable '+rows);
  const text='// Generated with scripts/echo-layouts.mjs. Rebuild packages when changing layouts.\nexport const layouts=[\n'+layouts.map(rows=>'  '+JSON.stringify(rows)).join(',\n')+'\n];\n';
  writeFileSync(new URL('../examples/originals/echo-express/levels.mjs',import.meta.url),text);
  console.log('Verified layouts',new Set(layouts.map(r=>r.join(''))).size);
}
