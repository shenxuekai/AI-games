import assert from 'node:assert/strict';
import {newRound,play,area,near,ray,clash,recipes,realtime} from '../examples/season/rules.mjs';

function shortest(start,goal,n,rocks) {
  const queue=[[start]],seen=new Set([start]);
  for(const path of queue) {
    const i=path.at(-1);
    if(i===goal)return path.slice(1);
    for(const j of near(n,i))if(!seen.has(j)&&!rocks.includes(j)){queue.push([...path,j]);seen.add(j);}
  }
}
function pack(s) {
  const queue=[{boats:s.boats,actions:[]}],seen=new Set();
  for(const {boats,actions} of queue){
    const key=boats.map(b=>b.join('')).sort().join(',');
    if(seen.has(key))continue;
    seen.add(key);
    if(boats.every(v=>!v.length||new Set(v).size===1&&v.length===s.cap))return actions;
    for(let i=0;i<boats.length;i++){
      const a=boats[i];
      if(!a.length||a.length===s.cap&&new Set(a).size===1)continue;
      let empty=false;
      for(let j=0;j<boats.length;j++){
        const b=boats[j];
        if(i===j||b.length>=s.cap||b.length&&b.at(-1)!==a.at(-1))continue;
        if(!b.length){
          if(empty||new Set(a).size===1)continue;
          empty=true;
        }
        const next=boats.map(b=>[...b]);next[j].push(next[i].pop());
        queue.push({boats:next,actions:[...actions,i,j]});
      }
    }
    assert.ok(seen.size<50000,'prism search exceeded a playable board');
  }
}
function mirrors(s) {
  const options=s.board.flatMap((v,i)=>v?[i]:[]);
  function search(i,depth) {
    if(!depth)return ray(s).hit?[]:null;
    for(let j=i;j<options.length;j++){
      const p=options[j];s.board[p]=3-s.board[p];
      const rest=search(j+1,depth-1);
      s.board[p]=3-s.board[p];
      if(rest)return [p,...rest];
    }
  }
  for(let i=1;i<=s.stage;i++){const found=search(0,i);if(found)return found;}
}
function picture({n,hints}) {
  const bits=Array.from({length:2**n},(_,i)=>i.toString(2).padStart(n,'0'));
  const sets=hints.map(hint=>bits.filter(b=>(b.split('0').filter(Boolean).map(x=>x.length).join(' ')||'0')===hint));
  function search(rows) {
    if(rows.length===n)return rows.join('').split('').flatMap((v,i)=>v==='1'?[i]:[]).concat(98);
    for(const row of sets[rows.length]){
      const rs=rows.concat(row);
      if(sets.slice(n).every((cols,i)=>cols.some(c=>c.startsWith(rs.map(x=>x[i]).join(''))))){
        const next=search(rs);if(next)return next;
      }
    }
  }
  return search([]);
}
function queens(n,list=[]) {
  if(n===list.length)return list;
  for(let i=0;i<n;i++) {
    const p=list.length*n+i;
    if(!list.some(j=>clash(n,p,j))){
      const answer=queens(n,[...list,p]);if(answer)return answer;
    }
  }
}
function path(n,rocks,visited) {
  if(visited.length+rocks.length===n*n)return visited.slice(1);
  const open=i=>!visited.includes(i)&&!rocks.includes(i);
  const degree=i=>near(n,i).filter(open).length;
  for(const i of near(n,visited.at(-1)).filter(open).sort((a,b)=>degree(a)-degree(b))){
    if(area(n,i,open).length<n*n-rocks.length-visited.length)continue;
    const seq=path(n,rocks,[...visited,i]);if(seq)return seq;
  }
}
function rotate(s,d=0){
  if(d>=4)return;
  for(const i of [0,1,3,4]) {
    const next=structuredClone(s);play(next,i);
    if(next.done||next.stage!==s.stage)return [i];
    const rest=rotate(next,d+1);if(rest)return [i,...rest];
  }
}
function decide(s) {
  const {slug,n,board}=s;
  switch(slug){
    case 'tide-beacon':return shortest(s.pos,s.keys[0]??n*n-1,n,s.rocks);
    case 'prism-dock':return pack(s);
    case 'paper-bridge':return [s.rows[s.turn].findIndex((v,i)=>Math.abs(s.pos-i)<2&&v!=='×')];
    case 'orchard-pairs':return [...new Set(s.cards)].flatMap(v=>s.cards.flatMap((c,i)=>c===v?[i]:[]));
    case 'tea-stall':return [1];
    case 'green-roof':return [s.turn%4];
    case 'night-market':return [s.turn%2?3:0];
    case 'bao-kitchen':return [...s.order];
    case 'inn-lights':return [s.rooms.includes(0)?s.rooms.indexOf(0):4];
    case 'coral-front':{
      const group=area(n,0,p=>board[p]===board[0]);
      return [board[group.flatMap(i=>near(n,i)).find(i=>!group.includes(i))]];
    }
    case 'silk-road':return [...Array.from({length:n-1},(_,i)=>i+1),...Array.from({length:n-1},(_,i)=>n*(i+2)-1)];
    case 'fox-circle':return [Array.from({length:49},(_,i)=>i).find(i=>!s.walls.includes(i)&&i!==s.fox)];
    case 'line-grove':return [board.indexOf(0)];
    case 'wind-grid':return [s.wired.flatMap(i=>near(n,i)).find(i=>!s.wired.includes(i))];
    case 'gravity-well':case 'hill-slide':return [4];
    case 'mirror-ray':return mirrors(s);
    case 'balance-bay':return [s.turn||board.indexOf(0)];
    case 'orbit-window':case 'wave-cut':return [0];
    case 'star-foundry':case 'moss-chain':{
      const a=board.findIndex((v,i)=>near(5,i).some(j=>board[j]===v));
      const b=near(5,a).find(i=>board[i]===board[a]);
      return slug==='moss-chain'?[a,b,b]:[a];
    }
    case 'fruit-stack':return [s.stacks.findIndex(c=>c.length<6||c.at(-1)===s.next)];
    case 'ink-mix':return s.target.flatMap((v,i)=>Array(v).fill(i)).concat(3);
    case 'rune-bag':{
      const craft=i=>i<3?[i]:recipes[i-3].flatMap(craft).concat(i);
      return craft(s.target).slice(0,40-s.turn);
    }
    case 'peak-view':return picture(s);
    case 'stargazer':return queens(n);
    case 'windmill':return rotate(s);
    case 'pocket-loop':return path(n,s.rocks,s.path);
    case 'shadow-code':return [...s.secret];
    case 'kite-step':return [(s.color+s.mode)%4];
    case 'parcel-sort':return [s.odd];
    case 'color-switch':return [s.order.indexOf(s.mode?s.word:s.color)];
    case 'train-time':return [0,1,2];
  }
}

export function solve(slug,seed) {
  const s=newRound(slug,seed),steps=[],timed=realtime.includes(slug);
  while(!s.done) {
    const moves=decide(s);
    assert.ok(moves?.length,slug+' stuck on stage '+s.stage+' seed '+seed);
    for(const p of moves){
      const ms=timed?s.time+450:0;
      assert.equal(play(s,p,ms),true,slug+' invalid '+p+' stage '+s.stage);
      steps.push(timed?ms*100+p:p);
      assert.ok(steps.length<500,slug+' too many moves');
    }
  }
  return {proof:{seed,steps},score:s.score,stage:s.stage,time:s.time};
}
