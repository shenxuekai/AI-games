// One symbol per 200 ms. A saved echo is a recording of a previous complete timeline.
export const TICK = 200, LIMIT = 100;
export const moves = {U:[0,-1], R:[1,0], D:[0,1], L:[-1,0]};
const belts = {'^':'U','>':'R','v':'D','<':'L'};
export const pad = c => 'abc'.indexOf(c);
export const gate = c => 'ABC'.indexOf(c);
export function board(rows) {
  const cells=rows.join(''), w=rows[0].length;
  const positions=c=>[...cells].flatMap((t,i)=>t===c?[i]:[]);
  const plates=[...'abc'].map(c=>cells.indexOf(c)).filter(i=>i>=0);
  const stars=positions('*');
  return {cells,w,h:rows.length,start:cells.indexOf('S'),end:cells.indexOf('E'),plates,stars,
    full:(1<<plates.length)-1,packages:(1<<stars.length)-1,
    max:Math.min(plates.length+1,3),freeze:cells.includes('~'),tunnels:positions('x')};
}
export function initial(b) {
  return {p:b.start,t:0,clock:0,hold:0,used:false,bag:0,charge:false,latched:0,won:false};
}
export const position=(track,t)=>track[Math.min(t,track.length-1)];
export function switches(b,s,ghosts,t=s.t) {
  let bits=s.latched;
  for(let i=0;i<b.plates.length;i++){
    const p=b.plates[i];
    if(s.p===p||ghosts.some(g=>position(g,t)===p))bits|=1<<i;
  }
  return bits;
}
export function active(c,t){
  if(c==='=')return t%10<5;
  if(c==='~')return t%10>=6;
  return true;
}
export function step(b,state,ghosts,cmd) {
  if(state.won||state.t>=LIMIT||typeof cmd!=='string'||cmd.length!==1||!'.URDLF'.includes(cmd))return null;
  const s={...state,t:state.t+1};
  if(cmd==='F'){
    if(!b.freeze||s.used)return null;
    s.used=true;s.hold=12;
  }
  if(s.hold)s.hold--;
  else s.clock++;
  const direction=belts[b.cells[s.p]]||cmd;
  if(moves[direction]){
    const [dx,dy]=moves[direction];
    const q=s.p+dx+dy*b.w,c=b.cells[q];
    const pass=c&&c!=='#'&&s.p%b.w+dx>=0&&s.p%b.w+dx<b.w
      &&active(c,s.clock)&&(gate(c)<0||((switches(b,state,ghosts)>>gate(c))&1))
      &&!(c==='!'&&ghosts.some(g=>position(g,s.t)===q||position(g,state.t)===q));
    if(pass)s.p=c==='x'?b.tunnels.find(i=>i!==q):q;
  }
  const tile=b.cells[s.p];
  if(tile==='*')s.bag|=1<<b.stars.indexOf(s.p);
  if(tile==='+'&&!s.latched)s.charge=true;
  if(pad(tile)>=0&&s.charge){s.latched=1<<pad(tile);s.charge=false;}
  s.won=s.p===b.end&&s.bag===b.packages&&switches(b,s,ghosts)===b.full;
  return s;
}
export function trace(b,ghosts,path){
  if(typeof path!=='string'||path.length>LIMIT)return null;
  let state=initial(b);
  const track=[state.p];
  for(const key of path) {
    state=step(b,state,ghosts,key);
    if(!state)return null;
    track.push(state.p);
  }
  return {state,track};
}
export function take(b,record){
  if(typeof record!=='string'||record.length>403)return null;
  const paths=record.split('/');
  if(paths.length>b.max+1)return null;
  const ghosts=[];
  let total=0;
  for(let i=0;i<paths.length;i++){
    const path=paths[i];
    if(!path)return null;
    const run=trace(b,ghosts,path);
    if(!run)return null;
    total+=path.length;
    if(i===paths.length-1) return run.state.won?{total,echoes:ghosts.length,ghosts,track:run.track}:null;
    if(run.state.won||run.state.p===b.start)return null;
    ghosts.push(run.track);
  }
  return null;
}
