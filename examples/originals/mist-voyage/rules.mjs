// Deterministic 64-day voyage. All prices, winds, positions and encounters derive from the chart number.
export const DAYS=64;
export const goods=['海盐','茶叶','瓷器','香木','靛蓝','星砂'];
export const value=[12,23,39,54,74,118];
export const ports=['白帆湾','橘灯浦','云杉岛','风笛港','月桂岬','石鲸镇','苍松屿','岚桥','澄海','鸥栖湾','露珠港','北极星'];
export const skies=['微风','顺风','海雾','风暴'];
export const ships=[
  {name:'燕尾帆',hold:12,hull:72,max:12,text:'轻帆灵巧，补给便宜'},
  {name:'苍鲸号',hold:23,hull:110,max:17,text:'大货舱，风暴减伤'},
  {name:'信天翁',hold:15,hull:88,max:19,text:'长途快航，远海探险加成'},
  {name:'海萤号',hold:16,hull:100,max:16,text:'深潜船，遗迹收益翻倍'},
  {name:'逐日号',hold:18,hull:90,max:15,text:'快递帆船，委托佣金加 25%'} 
];
export const crew=[
  ['领航员',102,'海雾不减速，每航段节约 1 份补给'],
  ['估价师',125,'每件货品的售价提高 6%'],
  ['船医',108,'靠岸自动恢复 6 点船体'],
  ['打捞师',145,'沉船和遗迹收益翻倍'],
  ['信使',130,'委托金增加 40%，多 2 天期限'],
  ['气象师',175,'风暴伤害减半，顺风额外获得 12 枚'],
  ['制图师',136,'发现新港多获 35 枚'],
  ['主厨',116,'每次靠岸补充 1 份粮食'],
  ['船匠',155,'改装费用降低 20%']
];
export const modes=[
  ['和风','多 100 枚，损伤减半',80],
  ['季风','标准航程与计分',100],
  ['狂澜','少 50 枚，航行损伤加重 50%',135]
];
export const talents=[
  ['行商','开局多 65 枚'],['帆匠','初始引擎升一级'],['学者','探索遗迹额外得 100 分']
];
export const bonds=[
  ['星图航线',0,6,'每段航程缩短 1 天'],
  ['商会特许',1,4,'交付委托再得 60 枚'],
  ['深潜队',3,8,'发现遗迹时船体恢复 15 点'],
  ['远航厨房',2,7,'靠岸再恢复 8 点船体'],
  ['踏浪而行',0,5,'不受风暴额外伤害']
];
export const upgrades=['货舱','引擎','船板','补给舱'];
export const beacons=[3,8,11];
export const events=[
  ['漂浮的木箱','水下的旧船慢慢倾斜，还有一次靠近它的机会。','打捞 · 船体 −10','收下 3 份补给'],
  ['海上集市','商人撑着花伞，愿用密封的香料箱换取一点现金。','用 28 枚换一箱货','修补船体 +12'],
  ['断桅的邮船','对方的信件沾了水，水手正向你挥舞一面白旗。','救援 · 补给 −3，声望 +3','抄录海图 +14 枚'],
  ['水下石门','沉没的拱门泛着光，涨潮前可以潜入一次。','探查 · 耗时 1 天，船体 −6','留下浮标 · 声望 +1'],
  ['海鸟引路','高处的白鸟正把你带向一条未标记的小径。','跟随 · 补给 −2，随机发现','记下航迹 · +24 枚'],
  ['旧船匠','锚链上挂着海草，老船匠愿意免费帮你一个忙。','修复船体 +24','补充物资 +6'],
  ['灯会开幕','居民请你帮忙运送仪式的灯笼。','捐 40 枚 · 声望 +4','参加夜市 · +25 枚'],
  ['海盗封航','海盗拦住了潮汐水道。想保住委托的期限，就得买一张通行证。','支付 45 枚 · 声望 +1','绕过暗礁 · 耗时 2 天'],
  ['沉船求救','三名遭遇海难的水手在礁石上等待救援，靠过去需要逆流穿过浅滩。','救援 · 船体 −8，声望 +5','传递求救信号 · 声望 +1'],
  ['夜航商人','一盏蓝灯下，商人展示了一箱星砂。能找到合适的买家吗？','用 52 枚购入星砂','看看行情 · 补给 +2'],
  ['珊瑚遗迹','珊瑚下隐约可见一张镶金星图。趁退潮下潜，还是先读完碑文？','下潜 · 补给 −4，发现遗迹','临摹碑文 · 声望 +2'],
  ['风暴眼','漩涡外有一条少有人知的捷径，穿越它可以赶回一天的航期。','强行穿越 · 船体 −14，省 1 天','观测潮汐 · 船体 +5'],
  ['漂流灯塔','守塔人正收集星砂用于点灯，愿意重金收购。','交 1 件星砂 · +210 枚，声望 +2','接受指引 · +20 枚']
];
const has=(s,i)=>s.crew.includes(i);
export const paired=(s,i)=>s.modern&&has(s,bonds[i][1])&&has(s,bonds[i][2]);
export const unlockedHulls=s=>s.modern?ships:ships.slice(0,3);
const sum=a=>a.reduce((x,y)=>x+y,0);
export const cargo=s=>sum(s.goods);
// Keep acquisition costs with the remaining inventory, including goods from encounters.
export const averageCost=(s,i)=>s.goods[i]?Math.round(s.costs[i]/s.goods[i]):0;
function unload(s,i,count){
  s.costs[i]-=Math.round(s.costs[i]*count/s.goods[i]);
  s.goods[i]-=count;
}
export function stats(s){
  const base=ships[s.ship];
  return {hold:base.hold+s.up[0]*5,hull:base.hull+s.up[2]*22,max:base.max+s.up[3]*6};
}
function rand(seed,...keys){
  let r=seed>>>0;
  for(const key of keys){
    r=Math.imul(r^key^0x9e3779b9,0x21f0aaad);
    r=Math.imul(r^(r>>>16),0x735a2d97);r^=r>>>15;
  }
  return r>>>0;
}
export function chart(seed,modern=false){
  const map=ports.map((name,i)=>{
    const roll=k=>rand(seed,i,k),out=(i+roll(1)%3)%6;
    return {name, x:13+i%4*25+roll(2)%11-5, y:16+Math.floor(i/4)*33+roll(3)%12-6,
      out,need:(out+1+roll(4)%5)%6,links:[],hire:(i+rand(seed,77))%(modern?crew.length:6)};
  });
  const link=(i,j)=>{map[i].links.push(j);map[j].links.push(i);};
  for(let i=0;i<12;i++){
    if(i%4<3)link(i,i+1);
    if(i<8)link(i,i+4);
    if(i<8&&i%4<3){
      if(rand(seed,12,i)%2)link(i,i+5);
      else link(i+1,i+4);
    }
  }
  return map;
}
export function create(seed,ship=0,mode=null,talent=0){
  const modern=mode!==null;
  if(modern&&(!modes[mode]||!Number.isInteger(mode)||!talents[talent]||!Number.isInteger(talent)))return null;
  if(!Number.isSafeInteger(seed)||seed<1||seed>4294967295||!Number.isInteger(ship)||ship<0||ship>=(modern?ships.length:3))return null;
  const map=chart(seed,modern),base=ships[ship];
  const s={seed,ship,map,mode,talent,modern,rescues:0,day:1,at:0,gold:[250,195,220,210,185][ship],hp:base.hull,food:base.max,goods:[0,0,0,0,0,0],costs:[0,0,0,0,0,0],
    up:[0,0,0,0],crew:[],visited:[0],lights:[],rep:0,deliveries:0,ruins:0,trip:0,
    order:null,offered:true,incident:null,done:false,actions:0,sales:[],buys:[],log:['船队抵达白帆湾。买入绿色标记的特产，去有需求的港口出售。']};
  if(modern){
    s.gold+=[100,0,-50][mode]+(talent===0?65:0);
    if(talent===1)s.up[1]=1;
  }
  stock(s);return s;
}
function stock(s){
  s.sales=goods.map(()=>0);s.buys=goods.map(()=>0);
  s.offered=true;
}
const log=(s,line)=>{s.log.unshift(line);s.log.length=Math.min(s.log.length,15);};
export function market(s,i,p=s.at,day=s.day){
  const port=s.map[p],base=value[i];
  const wave=Math.floor((day-1)/5),local=p===s.at;
  const trend=rand(s.seed,p,i,wave)%39-19;
  const factor=i===port.out?65:i===port.need?157:100;
  const mid=base*(factor+trend)/100;
  const bought=local?s.buys[i]:0,sold=local?s.sales[i]:0;
  return {buy:Math.ceil(mid*(1.09+.024*bought)),sell:Math.max(1,Math.floor(mid*((has(s,1)?.96:.90)-Math.min(.35,.018*sold)))),
    stock:Math.max(0,(i===port.out?14:3+rand(s.seed,p,i,66,wave)%4)-bought),trend};
}
export function order(s){
  if(s.order||!s.offered)return null;
  const port=s.map[s.at];
  const to=port.links[rand(s.seed,s.trip,55)%port.links.length];
  const item=port.out,qty=value[item]>50?1:2+(s.trip%2);
  return {to,item,qty,expires:s.day+4+(has(s,4)?2:0),pay:Math.floor((value[item]*qty+55)*(has(s,4)?1.4:1)*(s.ship===4?1.25:1))};
}
export function route(s,to){
  const home=s.map[s.at],port=s.map[to];
  if(!port||!home.links.includes(to))return null;
  const length=Math.hypot(port.x-home.x,(port.y-home.y)*.75);
  const r=rand(s.seed,s.day,s.at,to)%100;
  const sky=r<40?0:r<65?1:r<85?2:3;
  const days=Math.max(1,Math.ceil(length/(16+3*s.up[1]+(s.ship===2?5:s.ship===4?3:0)))+(sky===2&&!has(s,0)?1:0)-(sky===1?1:0)-(paired(s,0)?1:0));
  const food=Math.max(1,days+(s.ship===1?1:0)-(has(s,0)?1:0));
  const baseHarm=(sky===3&&!paired(s,4)?Math.ceil((s.ship===1?15:24)*(has(s,5)?.5:1)):sky===2?4:2);
  const harm=Math.ceil(baseHarm*(s.mode===0?.5:s.mode===2?1.5:1));
  return {to,days,sky,food,harm};
}
export const fee=(s,i)=>Math.round((100+120*s.up[i])*(has(s,8)?.8:1));
export const lightFee=s=>180+s.lights.length*140;
export const shipFee=s=>s.ship===0?240:320;
export function appraisal(s){
  let inventory=0;
  for(let i=0;i<6;i++)for(let j=0;j<s.goods[i];j++)
    inventory+=market({...s,sales:s.sales.map((v,k)=>k===i?v+j:v)},i).sell;
  const trade=s.gold+inventory;
  const explore=(s.visited.length-1)*45+s.ruins*(s.talent===2?185:85);
  const honor=s.rep*28+s.lights.length*400+(s.lights.length===3?800:0);
  const fleet=sum(s.up)*100+(s.ship===0?0:120)+s.crew.length*65;
  const factor=s.modern?modes[s.mode][2]:100;
  return {trade,explore,honor,fleet,factor,total:Math.floor((trade+explore+honor+fleet)*factor/100)};
}
function restore(s,n){s.hp=Math.min(stats(s).hull,s.hp+n);}
function supply(s,n){s.food=Math.min(stats(s).max,s.food+n);}
function arrive(s,to){
  const r=route(s,to);
  if(!r||r.food>s.food||r.harm>=s.hp)return false;
  s.trip++;s.day+=r.days;s.food-=r.food;s.hp-=r.harm;s.at=to;
  log(s,'第 '+s.day+' 天 · '+skies[r.sky]+'抵达'+ports[to]+'，消耗 '+r.food+' 份补给。');
  if(!s.visited.includes(to)){
    s.visited.push(to);const gift=(s.ship===2?56:30)+(has(s,6)?35:0);s.gold+=gift;
    log(s,'发现新港，海图奖励 +'+gift+' 枚。');
  }
  if(has(s,2))restore(s,paired(s,3)?14:6);
  if(has(s,7))supply(s,1);
  if(has(s,5)&&r.sky===1)s.gold+=12;
  stock(s);
  if(s.order&&s.day>s.order.expires){s.order=null;log(s,'委托到期，货物仍在船上。');}
  if(s.day<=DAYS&&(s.trip%3===1||rand(s.seed,s.trip,43)%5===0))
    s.incident=rand(s.seed,s.trip,to,81)%(s.modern?events.length:7);
  return true;
}
export function canPick(s){
  return [s.hp>10,s.gold>=28&&cargo(s)<stats(s).hold,s.food>=3,s.hp>6,s.food>=2,true,s.gold>=40,s.gold>=45,s.hp>8,s.gold>=52&&cargo(s)<stats(s).hold,s.food>=4,s.hp>14,s.goods[5]>0][s.incident];
}
function resolve(s,yes){
  if(yes&&!canPick(s))return false;
  const n=rand(s.seed,s.trip,86),bonus=has(s,3)?2:1;
  const before=s.gold;
  const ruin=amount=>{
    s.ruins++;s.gold+=amount*bonus*(s.ship===3?2:1);
    if(paired(s,2))restore(s,15);
  };
  let more='';
  switch(s.incident){
    case 0:if(yes){s.hp-=10;s.gold+=(45+n%80)*bonus;}else supply(s,3);break;
    case 1:if(yes){s.gold-=28;const i=2+n%4;s.goods[i]++;s.costs[i]+=28;more=' · 获得'+goods[i];}else restore(s,12);break;
    case 2:if(yes){s.food-=3;s.rep+=3;}else s.gold+=14;break;
    case 3:if(yes){s.hp-=6;s.day++;ruin(40+n%66);}else s.rep++;break;
    case 4:if(yes){s.food-=2;s.gold+=40+n%105;}else s.gold+=24;break;
    case 5:if(yes)restore(s,24);else supply(s,6);break;
    case 6:if(yes){s.rep+=4;s.gold-=40;}else s.gold+=25;break;
    case 7:if(yes){s.gold-=45;s.rep++;}else s.day+=2;break;
    case 8:if(yes){s.hp-=8;s.rep+=5;s.rescues++;}else s.rep++;break;
    case 9:if(yes){s.gold-=52;s.goods[5]++;s.costs[5]+=52;}else supply(s,2);break;
    case 10:if(yes){s.food-=4;ruin(55+n%55);}else s.rep+=2;break;
    case 11:if(yes){s.hp-=14;s.day--;}else restore(s,5);break;
    case 12:if(yes){unload(s,5,1);s.gold+=210;s.rep+=2;}else s.gold+=20;break;
  }
  if(s.order&&s.day>s.order.expires)s.order=null;
  const diff=s.gold-before;
  log(s,events[s.incident][0]+(diff?' · '+(diff>0?'+':'')+diff+' 枚':' · 已处理')+more);
  s.incident=null;return true;
}
// A compact integer log lets the host replay even a long voyage without trusting balances.
function act(s,id){
  if(s.incident!==null)return id===80||id===81?resolve(s,id===80):false;
  const st=stats(s);
  if(id<6){
    const {buy,stock}=market(s,id);
    if(s.gold<buy||!stock||cargo(s)>=st.hold)return false;
    s.gold-=buy;s.goods[id]++;s.costs[id]+=buy;s.buys[id]++;return true;
  }
  if(id>=10&&id<16){
    const i=id-10;
    if(!s.goods[i])return false;
    s.gold+=market(s,i).sell;s.sales[i]++;unload(s,i,1);return true;
  }
  if(id>=20&&id<32)return arrive(s,id-20);
  if(id>=40&&id<44){
    const i=id-40,price=fee(s,i);
    if(s.up[i]>=3||s.gold<price)return false;
    s.gold-=price;s.up[i]++;
    if(i===2)restore(s,22);
    if(i===3)supply(s,6);
    log(s,upgrades[i]+'升至 '+s.up[i]+' 级。');return true;
  }
  if(id>=50&&id<(s.modern?59:56)){
    const i=id-50;
    if(s.crew.length>=3||has(s,i)||s.gold<crew[i][1]||i!==s.map[s.at].hire)return false;
    s.gold-=crew[i][1];s.crew.push(i);log(s,crew[i][0]+'登船。');return true;
  }
  if(id>=60&&id<(s.modern?65:63)){
    const i=id-60;
    if(s.ship===i||s.gold<shipFee(s)||s.visited.length<4||cargo(s)>ships[i].hold+s.up[0]*5)return false;
    s.gold-=shipFee(s);s.ship=i;s.food=Math.min(s.food,stats(s).max);s.hp=stats(s).hull;
    log(s,'换乘'+ships[i].name+'，原有改装保留。');return true;
  }
  switch(id){
    case 70:{
      const qty=Math.min(st.max-s.food,Math.floor(s.gold/(s.ship===0?2:3)));
      if(!qty)return false;
      s.gold-=qty*(s.ship===0?2:3);s.food+=qty;return true;
    }
    case 71:{
      const hp=Math.min(st.hull-s.hp,s.gold);
      if(!hp)return false;
      s.gold-=hp;s.hp+=hp;return true;
    }
    case 72:
      if(!order(s))return false;
      s.order=order(s);s.offered=false;log(s,'已接委托，货物需自行购买。');return true;
    case 73:{
      const a=s.order;
      if(!a||a.to!==s.at||a.expires<s.day||s.goods[a.item]<a.qty)return false;
      unload(s,a.item,a.qty);const reward=a.pay+(paired(s,1)?60:0);
      s.gold+=reward;s.rep+=2;s.deliveries++;s.order=null;s.offered=false;
      log(s,'如期交货，获得 '+reward+' 枚和 2 声望。');return true;
    }
    case 74:
      if(!s.order)return false;
      s.order=null;s.offered=false;return true;
    case 75:
      if(!beacons.includes(s.at)||s.lights.includes(s.at)||s.gold<lightFee(s))return false;
      s.gold-=lightFee(s);s.lights.push(s.at);s.rep+=3;log(s,'点亮'+ports[s.at]+'的灯塔，声望 +3。');return true;
    case 76:
      s.day+=3;s.hp=st.hull;s.food=st.max;s.order=null;s.gold+=10;
      log(s,'在港务所帮工三天，补满船体与物资，净得 10 枚。');return true;
    case 77:if(s.day<20||s.at!==0)return false;s.done=true;return true;
    default:return false;
  }
}
export const MAX_ACTIONS=4200;
export function play(s,cmd){
  if(!s||s.done||!Number.isInteger(cmd)||cmd<0||cmd>81||!act(s,cmd))return false;
  s.actions++;
  if(s.day>DAYS||s.actions>=MAX_ACTIONS)s.done=true;
  return true;
}
export function restoreVoyage(proof){
  if(!proof||!Array.isArray(proof.steps)||proof.steps.length>MAX_ACTIONS||!Number.isInteger(proof.ship))return null;
  if(proof.edition!==undefined&&proof.edition!==2)return null;
  if(proof.edition===2&&(!Number.isInteger(proof.mode)||!Number.isInteger(proof.talent)))return null;
  const s=proof.edition===2?create(proof.seed,proof.ship,proof.mode,proof.talent):create(proof.seed,proof.ship);
  if(!s)return null;
  for(const cmd of proof.steps)if(!play(s,cmd))return null;
  return s;
}
export function replay(proof) {
  const s=restoreVoyage(proof);
  return s?.done?appraisal(s).total:null;
}
