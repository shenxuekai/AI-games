import {restoreVoyage,appraisal,paired,bonds,ships,ports} from './rules.mjs';

export const locks=['','单局探索 4 港','点亮首座灯塔','探明一处遗迹','单局交付 3 单'];
export const endings=[
  ['三塔齐明','三道光束划开长夜，往来船只从此认得归途。','点亮全部灯塔'],
  ['群岛志','你绘完最后一处海岬，下一代船长有了完整的海图。','探索全部 12 港'],
  ['黄金商会','船舱的账本摞成高塔，你建立了第一家跨岛商会。','资产达到 2500'],
  ['灯下驿站','信笺和茶香穿过雾带，群岛之间有了一条固定邮路。','交付至少 5 单'],
  ['潜海纪年','沉在海底的石碑终于拼合，失落港湾的名字重现天日。','探索 2 处遗迹'],
  ['海上守望者','返港那天，获救的船员沿着长堤举起了纸灯。','海难救援或声望达到 12'],
  ['季风归航','帆布沾着海盐。下一场季风来临时，你还会回来。','平安结束航程']
];
export function ending(s){
  return [s.lights.length===3,s.visited.length===12,appraisal(s).trade>=2500,
    s.deliveries>=5,s.ruins>=2,s.rescues>0||s.rep>=12,true].findIndex(Boolean);
}
export const medals=['初航','商路新星','四海为家','探秘者','守塔人','风雨同舟','海难救援','群岛邮差','三塔齐明','狂澜领航','财富之潮'];
const flags=(array,length)=>Array.from({length},(_,i)=>array?.[i]===true);
function compact(log){
  const {seed,ship,steps,edition,mode,talent}=log;
  return edition===2?{seed,ship,steps,edition,mode,talent}:{seed,ship,steps};
}
export function restoreSea(raw){
  if(!raw||Array.isArray(raw)||typeof raw!=='object'||!Number.isSafeInteger(raw.best)||raw.best<0)return null;
  const s=raw.voyage?restoreVoyage(raw.voyage):null;
  if(raw.voyage&&(!s||s.done))return null;
  const g={best:raw.best,voyage:s?compact(raw.voyage):null,unlocked:flags(raw.unlocked,ships.length),
    medals:flags(raw.medals,medals.length),endings:flags(raw.endings,endings.length)};
  g.unlocked[0]=true;
  if(s)advance(g,s,raw.voyage);
  return g;
}
export function advance(g,s,log){
  const won=[];
  const obtain=(list,tests,names)=>tests.forEach((ok,i)=>{
    if(ok&&!list[i]){list[i]=true;won.push(names[i]);}
  });
  obtain(g.unlocked,[true,s.visited.length>=4,s.lights.length,s.ruins,s.deliveries>=3],ships.map(p=>p.name));
  obtain(g.medals,[s.trip,s.deliveries,s.visited.length>=6,s.ruins,s.lights.length,
    bonds.some((_,i)=>paired(s,i)),s.rescues,s.deliveries>=3,s.lights.length===3,
    s.done&&s.mode===2&&s.lights.length>0,s.gold>=2500],medals);
  if(s.done){
    g.endings[ending(s)]=true;
    g.best=Math.max(g.best,appraisal(s).total);
  }
  g.voyage=s.done?null:compact(log);
  return won;
}
export function seaGrowth(g){
  const active=g.voyage&&restoreVoyage(g.voyage);
  const summary=active?ports[active.at]+' · 第 '+active.day+' 天 · 灯塔 '+active.lights.length+'/3':'最佳 '+g.best+' 分 · 结局 '+g.endings.filter(Boolean).length+'/'+endings.length;
  return {summary,progress:active?active.day:g.endings.filter(Boolean).length,total:active?64:endings.length,canResume:!!active,
    achievements:medals.filter((_,i)=>g.medals[i]),
    unlocks:[...ships.filter((_,i)=>g.unlocked[i]).map(s=>s.name),...endings.filter((_,i)=>g.endings[i]).map(e=>e[0])] };
}
