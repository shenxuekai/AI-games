import {levels,replay} from './rules.mjs';
import {board,take} from './engine.mjs';
import {bonusLayouts,targetTicks} from './bonus.mjs';

export const maps=[...levels,...bonusLayouts.map(board)];
export const skins=[
  ['落日橙',0,'#ff952f','#f53755'],['极光绿',3,'#53e7b8','#278dff'],
  ['樱花粉',18,'#ff93d7','#a777ff'],['星尘金',60,'#ffe977','#f47e35'],
  ['月光白',-1,'#ffffff','#6d66ff']
];
export const hidden=['雨后天台','逆行车票','末班浮桥','停摆时钟','相逢一瞬','天外来信'];
export const thresholds=[3,12,24,40,60,90];
export const mailbox=5*levels[0].w+9;
export const dayNumber=(now=Date.now())=>Math.floor((now+28800000)/86400000);
export const dailyLevel=day=>((day*17+3)%48+48)%48;
export const label=n=>n<60?'第 '+(n+1)+' 关':hidden[n-60];
export const target=n=>targetTicks[n]/5;
export function rating(n,line){
  if(!line)return 0;
  const count=line.split('/').length-1;
  return 1+Number(count<=maps[n].plates.length)+Number(count<maps[n].plates.length||line.length-count<=targetTicks[n]);
}
export const stars=n=>'★'.repeat(n)+'☆'.repeat(3-n);
export const totalStars=g=>g.records.reduce((sum,path,i)=>sum+rating(i,path),0);
export function canWear(g,i){
  return i===4?!!g.souvenir:!!skins[i]&&totalStars(g)>=skins[i][1];
}
export function challenge(n,line){
  return 'ES1-'+(n+1)+'-'+line;
}
export function decode(code){
  if(typeof code!=='string'||code.length>460)return null;
  const parts=/^ES1-([1-9]\d?)-([.URDLF/]+)$/.exec(code.trim().toUpperCase());
  if(!parts)return null;
  const n=+parts[1]-1,path=parts[2];
  return maps[n]&&take(maps[n],path)?{n,path}:null;
}
export function restoreEcho(raw){
  const value=Array.isArray(raw)?{records:raw}:raw;
  if(!value||!Array.isArray(value.records)||value.records.length&&replay(value.records)===null)return null;
  const g={records:value.records,bonus:Array(6).fill(null),daily:null,souvenir:null,suit:0};
  if(value.bonus!=null){
    if(!Array.isArray(value.bonus)||value.bonus.length!==6)return null;
    for(const [i,line] of value.bonus.entries())if(line!==null){
      if(totalStars(g)<thresholds[i]||!take(maps[i+60],line))return null;
      g.bonus[i]=line;
    }
  }
  if(value.daily!=null){
    const {day,path}=value.daily;
    if(!Number.isSafeInteger(day)||day<1||day>100000||!take(maps[dailyLevel(day)],path))return null;
    g.daily={day,path};
  }
  if(value.souvenir!=null){
    if(!take(levels[0],value.souvenir)?.track.includes(mailbox))return null;
    g.souvenir=value.souvenir;
  }
  if(Number.isInteger(value.suit)&&canWear(g,value.suit))g.suit=value.suit;
  return g;
}
export function echoGrowth(g){
  const score=totalStars(g),n=g.records.length,secret=g.bonus.filter(Boolean).length;
  const awards=[
    [n>0,'首次签收'],[score>=12,'星光快递员'],[n>=12,'街区领航员'],
    [g.daily,'每日准点'],[g.souvenir,'天台来信'],[secret,'暗巷探险家'],
    [n===60,'全城通达'],[score===180,'满星传说'],[secret===6,'隐秘专线']
  ];
  return {summary:n+' / 60 关 · '+score+' 星 · 隐藏 '+secret+'/6',progress:n,total:60,
    canResume:n<60,achievements:awards.filter(a=>a[0]).map(a=>a[1]),
    unlocks:skins.filter((s,i)=>canWear(g,i)).map(s=>String(s[0]))};
}
