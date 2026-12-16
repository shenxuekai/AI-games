import {$,button as btn,init,start,finish,save,beep,audioButton} from './runtime.mjs';
import {averageCost,play,restoreVoyage,stats,DAYS,ships,crew,goods,ports,market,route,order,canPick,events,beacons,shipFee,lightFee,fee,skies,cargo,appraisal,upgrades,bonds,paired,unlockedHulls,modes,talents} from './rules.mjs';
import {drawChart} from './chart.mjs';

import {restoreSea,locks,advance,ending,endings,medals} from './progress.mjs';
const root=document.querySelector('main');
let state,record,chosen=0,mode=1,talent=0,selected=null,tab='chart',stopChart,notice='',busy=false,modal='';
const progress=restoreSea(await init())||restoreSea({best:0});
const unlocked=progress.unlocked;
let saved=progress.voyage;
const names={chart:'海图',trade:'市场',dock:'船坞',book:'日志'};
function keepVoyage(){
  const won=advance(progress,state,record);
  if(won.length)notice='获得 · '+won.join('、');
  saved=progress.voyage;
  save(progress);
}
function change(name,html){
  stopChart?.();stopChart=null;
  root.className=name;root.innerHTML=html;
}
function menu(){
  change('landing','<div class="tint"></div><section><small>THE MIST ARCHIPELAGO</small><h1>雾海商路</h1>'+
    '<p>十二座岛，三盏灯塔。<br>在季风结束前，写下你的海上传奇。</p>'+
    '<div class="actions">'+(saved?btn('continue','继续航程 · 第 '+restoreVoyage(saved).day+' 天','primary'):'')+
    btn('choose','新航程',saved?'':'primary')+btn('atlas','航海图鉴')+'</div><span>64 天航期　·　个人纪录 '+progress.best+' 分</span></section>');
}
function atlas(){
  change('choose','<section><div class="headline"><h2>航海图鉴</h2>'+btn('menu','返回')+'</div>'+
    '<h3>船长勋章 · '+progress.medals.filter(Boolean).length+' / '+medals.length+'</h3><div class="ribbons">'+
    medals.map((m,i)=>'<span class="'+(progress.medals[i]?'earned':'')+'">'+m+'</span>').join('')+'</div>'+
    '<h3>航程结局 · '+progress.endings.filter(Boolean).length+' / '+endings.length+'</h3><small>按顺序记录首个符合条件的结局。</small>'+
    endings.map(([title,desc,tip],i)=>line(info(progress.endings[i]?'✦ '+title:'未解锁',progress.endings[i]?desc:tip))).join('')+'</section>');
}
function selectOptions(id,values,which){
  return '<div class="choices">'+values.map(([name,,factor],i)=>btn(id+'-'+i,name+(factor?' ×'+factor/100:''),i===which?'focus':'')).join('')+'</div>'+
    '<small>'+values[which][1]+'</small>';
}
function choose(){
  const scroll=root.className==='choose'?root.querySelector('section').scrollTop:0;
  change('choose','<section><div class="headline"><h2>定制航程</h2>'+btn('menu','返回')+'</div>'+
    '<h3>海况与积分</h3>'+selectOptions('mode',modes,mode)+
    '<h3>船长天赋</h3>'+selectOptions('talent',talents,talent)+
    '<div class="ships">'+ships.map((p,i)=>btn('ship-'+i,'<b>'+p.name+'</b><small>'+p.text+'</small><span>'+(unlocked[i]?'货舱 '+p.hold+'　船体 '+p.hull+'　补给 '+p.max:locks[i]+'后解锁')+'</span>',i===chosen?'focus':'',!unlocked[i])).join('')+
    '<p>在市场低买高卖，点亮风笛港、澄海和北极星的灯塔。</p>'+
    btn('new',saved?'覆盖当前航程并启航':'扬帆起航','primary wide launch')+'</section>');
  root.querySelector('section').scrollTop=scroll;
}
function launch(resume){
  record=resume?saved:{seed:crypto.getRandomValues(new Uint32Array(1))[0]||1,ship:chosen,steps:[],edition:2,mode,talent};
  state=restoreVoyage(record);
  start();beep(294,440,587);
  tab=resume?'chart':'trade';selected=null;modal='';notice='';busy=false;
  if(!resume)keepVoyage();
  render();
}
const action=(id,name,disabled=false,style='')=>btn('cmd-'+id,name,style,disabled);
const tally=(key,n,max)=>'<span>'+key+' <b>'+n+(max?'/'+max:'')+'</b></span>';
const color=(i,text)=>'<span class="product i'+i+'">'+text+'</span>';
const line=(a,b='')=>'<div class="row"><div>'+a+'</div>'+b+'</div>';
const info=(title,desc)=>'<b>'+title+'</b><small>'+desc+'</small>';
const illum=s=>beacons.includes(s.at)&&!s.lights.includes(s.at);
function orderPanel(s){
  const a=s.order||order(s);
  if(!a)return '<small>本港委托已处理。抵达下一港可接新委托。</small>';
  const target=a.to===s.at;
  const summary=info((s.order?'在途':'委托')+' · '+ports[a.to]+' 收 '+goods[a.item]+' ×'+a.qty,'交货得 '+a.pay+' 枚及 2 声望 · 第 '+a.expires+' 天截止');
  return line(summary,s.order?(target?action(73,'交货',s.goods[a.item]<a.qty,'primary'):action(74,'放弃')):action(72,'接单',false,'accent'));
}
function trade(s,st){
  const port=s.map[s.at];
  return '<div class="headline"><h2>'+port.name+'市集</h2><small>每 5 天变价 · 数量影响行情</small></div>'+
    '<div class="contract">'+orderPanel(s)+'</div>'+
    '<div class="trade header"><span>商品</span><span>持有 / 均价</span><span>买价</span><span>卖价</span></div>'+
    goods.map((name,i)=>{
      const {stock,buy,sell}=market(s,i);
      return '<div class="trade"><div>'+color(i,name)+(port.out===i?'<em>产</em>':port.need===i?'<em class="hot">需</em>':'')+'</div><strong>'+s.goods[i]+(s.goods[i]?' / '+averageCost(s,i):'')+'</strong>'+
        action(i,stock?'买 '+buy:'售罄',!stock||cargo(s)>=st.hold||s.gold<buy,'buy')+action(10+i,'卖 '+sell,!s.goods[i],'sell')+'</div>';
    }).join('')+ '<small>每次买卖 1 件。接单后自行备货，抵达目的港再点「交货」。</small>';
}
function teamwork(s){
  if(!s.modern)return '';
  return '<h3>船员搭配</h3>'+bonds.map(([name,a,b,tip],i)=>line(info((paired(s,i)?'✦ ':'')+name+' · '+crew[a][0]+' + '+crew[b][0],tip),paired(s,i)?'生效':'')).join('');
}
function dock(s,st){
  const hire=s.map[s.at].hire;
  return '<h2>'+ships[s.ship].name+' · 船务</h2>'+
    line(info('物资与修理','每份补给 '+(s.ship===0?2:3)+' 枚，1 枚修复 1 点'),'<div class="group">'+action(70,'补满',s.food===st.max||s.gold<(s.ship===0?2:3))+action(71,'修船',s.hp===st.hull||!s.gold)+'</div>')+
    line(info('港口帮工','消耗 3 天，补满船体和物资，放弃委托'),action(76,'帮工'))+
    (beacons.includes(s.at)?line(info(ports[s.at]+'灯塔','点亮后获得 3 声望和 400 分'),illum(s)?action(75,'点亮 '+lightFee(s),s.gold<lightFee(s),'primary'):'已点亮'):'')+
    '<h3>改装 · 每项最多 3 级</h3>'+upgrades.map((n,i)=>line(info(n+'  Lv.'+s.up[i],['容量 +5','缩短航行时间','耐久 +22','补给上限 +6'][i]),action(40+i,s.up[i]>=3?'已满':'升级 '+fee(s,i),s.up[i]>=3||s.gold<fee(s,i)))).join('')+
    '<h3>酒馆 · 已招募 '+s.crew.length+' / 3</h3>'+
    line(info(crew[hire][0],crew[hire][2]),action(50+hire,s.crew.includes(hire)?'已招募':'招募 '+crew[hire][1],s.crew.includes(hire)||s.crew.length>=3||s.gold<crew[hire][1]))+
    (s.crew.length?'<small>随船 · '+s.crew.map(i=>crew[i][0]).join('、')+'</small>':'')+
    teamwork(s)+'<h3>换船 · 探索 4 座港口后开放</h3>'+unlockedHulls(s).map((v,i)=>i===s.ship?'':line(info(v.name+' · 货舱 '+(v.hold+5*s.up[0]),v.text),
      action(60+i,'换船 '+shipFee(s),s.visited.length<4||s.gold<shipFee(s)||cargo(s)>v.hold+5*s.up[0]))).join('');
}
function map(s){
  return '<div class="map" id="map"><canvas></canvas>'+s.map.map((p,i)=>{
    const near=s.map[s.at].links.includes(i);
    return '<button data-port="'+i+'" class="'+(i===s.at?'here':i===selected?'target':near?'near':'far')+'">'+(s.order?.to===i?'✉ ':beacons.includes(i)?'✦ ':'')+p.name+'</button>';
  }).join('')+'</div>';
}
function chart(s){
  const r=route(s,selected);
  if(!r)return '<h2>'+ports[s.at]+' · 靠岸</h2><p>点海图上相连的港口查看航线。红色航路有风暴，✦ 标出灯塔。</p>'+
    '<small>'+notice+'</small>';
  const p=s.map[selected],left=s.hp-r.harm;
  const urgent=r.food>s.food||left<1;
  const forecast=i=>market(s,i,selected,s.day+r.days).sell;
  const quote=i=>{
    const sell=forecast(i),gain=sell-averageCost(s,i);
    const delta=s.goods[i]?' ('+(gain>0?'+':'')+gain+')':'';
    return color(i,goods[i]+' '+sell+delta+(p.need===i?' ↑':''));
  };
  const items=goods.map((_,i)=>i).filter(i=>s.goods[i]||i===p.need||i===s.map[s.at].out);
  return '<div class="headline"><h2>驶向'+p.name+'</h2><strong class="weather w'+r.sky+'">'+skies[r.sky]+' · '+r.days+' 天</strong></div>'+
    '<div class="trip"><span>补给 −'+r.food+'</span><span>船体 −'+r.harm+'</span><span>第 '+(s.day+r.days)+' 天抵达</span></div>'+
    '<div class="quote">'+items.map(quote).join('')+'</div>'+
    '<small>预计卖价（单件毛利） · '+goods[p.out]+'为特产，急需'+goods[p.need]+(s.day+r.days>DAYS?' · 此行自动结算':'')+'</small>'+
    '<div class="actions">'+(urgent?btn('dock','去船坞补给或修理','primary'):action(20+selected,'启航 → '+p.name,false,'primary'))+
    (s.at===0&&s.day>=20?btn('retire','结算'):btn('trade','市场'))+'</div>'+
    '<div class="side-extra"><h3>航行目标 · 灯塔 '+s.lights.length+' / 3</h3><p>'+beacons.map(i=>(s.lights.includes(i)?'✓ ':'✦ ')+ports[i]).join('　')+'</p>'+
    '<small>在灯塔港的船坞投资建造。三塔全亮另奖 800 分。</small></div>';
}
function breakdown(s){
  const a=appraisal(s);
  return '<small>'+(s.modern?modes[s.mode][0]+' · '+talents[s.talent][0]:'旧航程')+'　总分倍率 ×'+a.factor/100+'</small><div class="breakdown">'+['资产','探索','声望与灯塔','船队'].map((v,i)=>tally(v,[a.trade,a.explore,a.honor,a.fleet][i])).join('')+'</div>';
}
function book(s){
  return '<div class="headline"><h2>航海日志</h2><b>预计 '+appraisal(s).total+' 分</b></div>'+breakdown(s)+
    '<p>已探索 '+s.visited.length+' / 12 港　委托 '+s.deliveries+' 单　声望 '+s.rep+'　遗迹 '+s.ruins+'</p>'+
    line(info('边境灯塔 '+s.lights.length+' / 3',beacons.map(i=>(s.lights.includes(i)?'✓':'·')+ports[i]).join(' ')),btn('dock','船坞'))+
    '<p>每开辟一港 +45，每处遗迹 +'+(s.talent===2?185:85)+'，声望每点 +28。灯塔每座 +400，全部点亮额外 +800。在第 64 天后按当地售价清算货舱。第 20 天起也可回白帆湾提前结算。</p>'+
    '<p>船员　'+(s.crew.map(n=>crew[n][0]).join('、')||'暂无')+'<br>海图编号　'+s.seed+'</p>'+
    '<div class="actions">'+btn('leave','保存并离开')+btn('retire','提前结算','',s.at!==0||s.day<20)+'</div>'+
    '<h3>近期航迹</h3>'+s.log.map(t=>'<p class="note">'+t+'</p>').join('');
}
function popup(s){
  if(s.incident===null&&!modal)return '';
  let content;
  if(s.incident!==null){
    const [name,desc,a,b]=events[s.incident];
    content='<small>SEA JOURNAL　/　海上奇遇</small><h2>'+name+'</h2><p>'+desc+'</p><div class="actions">'+action(80,a,!canPick(s),'primary')+action(81,b)+'</div>';
  }else if(modal==='retire'){
    content='<h2>提前结算航程？</h2><p>船上的货物会按当前卖价清算，航程结束后无法继续。</p><div class="actions">'+action(77,'确认结算',false,'primary')+btn('close','继续航行')+'</div>';
  }else{
    content='<h2>船长手册</h2><p>① 在市场买标有「产」的低价货，也可以接取委托。<br>② 选海图上相连的岛，比较预计卖价和天气，点「启航」。<br>③ 到达后在市场卖货或交货。船坞可补给、修船、改装、招人；资金不足可帮工。<br>④ 建造三座灯塔，航期结束前尽量积累资产。日志里可以查看计分明细。</p>'+btn('close','明白了','primary');
  }
  return '<div class="scrim"><section role="dialog" aria-modal="true">'+content+'</section></div>';
}
function render(scroll=0,travel=0){
  const s=state,st=stats(s);
  if(s.done){
    const a=appraisal(s);
    return change('end','<section><small>THE LAST TIDE　 /　航程结束</small><h1>'+endings[ending(s)][0]+'</h1><p>'+endings[ending(s)][1]+'</p>'+ 
      '<h2>'+a.total+' 分</h2>'+breakdown(s)+'<p>航行 '+Math.min(64,s.day)+' 天 · 探索 '+s.visited.length+' 港 · 灯塔 '+s.lights.length+' / 3 · 委托 '+s.deliveries+' 单</p>'+
      '<div class="actions">'+btn('choose','新航程','primary')+btn('menu','返回首页')+'</div></section>');
  }
  if(selected===null||selected===s.at)selected=s.order&&route(s,s.order.to)?s.order.to:s.map[s.at].links[0];
  const body=tab==='chart'?chart(s):tab==='trade'?trade(s,st):tab==='dock'?dock(s,st):book(s);
  const nav='<nav>'+Object.entries(names).map(([k,v])=>btn(k,v,k===tab?'active':'')).join('')+'</nav>';
  change(tab==='chart'?'world chart':'world','<div class="compass" '+(modal||s.incident!==null?'inert':'')+'><header><b>'+ports[s.at]+'</b>'+
    tally('第',s.day,DAYS)+'<span class="gold">◆ '+s.gold+'</span>'+tally('货',cargo(s),st.hold)+
    tally('粮',s.food,st.max)+tally('船',s.hp,st.hull)+btn('help','?')+audioButton()+'</header>'+
    '<div class="content">'+map(s)+'<aside>'+nav+'<div class="paper" id="panel">'+body+'</div></aside></div>'+
    '<footer role="status">'+(notice||s.log[0])+'</footer></div>'+popup(s));
  $('panel').scrollTop=scroll;
  if(travel){root.querySelector('.compass').inert=true;}
  stopChart=drawChart($('map'),s,selected,travel);
}
function turn(id){
  const s=state;
  const scroll=$('panel').scrollTop;
  const before=s.gold,entry=s.log[0];
  if(!play(s,id))return;
  record.steps.push(id);
  const sailing=id>=20&&id<32;
  if(sailing){tab='trade';selected=null;beep(330,440,554);}
  else if(id>=80)beep(494,659);
  else beep(id>=10?550:370);
  modal='';
  const delta=s.gold-before;
  notice=entry!==s.log[0]?s.log[0]:id<16?(id<6?'买入':'卖出')+goods[id%10]+' · '+(delta>0?'+':'')+delta+' 枚':id===70?'已补充物资':id===71?'已修复船体':'航海日志已更新';
  if(s.done){
    const score=appraisal(s).total;
    keepVoyage();finish(score,record);beep(294,370,440,587,740);
  }else keepVoyage();
  render(sailing?0:scroll);
}
root.addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b||b.disabled||busy)return;
  const a=b.dataset.action;
  if(b.hasAttribute('data-port')){
    const i=Number(b.dataset.port);
    if(i===state.at){tab='trade';notice='已靠岸 · 可在市场交易。';}
    else if(route(state,i)){tab='chart';selected=i;notice='橙色航线为已选目的地，点启航出发。';}
    else {tab='chart';selected=i;notice='航程太远，请经由相连港口中转。';}
    return render();
  }
  if(!a)return;
  if(a==='atlas')return atlas();
  if(a.startsWith('mode-')){mode=+a.slice(5);return choose();}
  if(a.startsWith('talent-')){talent=+a.slice(7);return choose();}
  if(a==='choose')return choose();
  if(a==='menu')return menu();
  if(a==='continue'||a==='new')return launch(a==='continue');
  if(a.startsWith('ship-')){chosen=+a.slice(5);return choose();}
  if(a==='leave'){keepVoyage();return menu();}
  if(a==='retire'||a==='help'){modal=a;return render();}
  if(a==='close'){modal='';return render();}
  if(Object.hasOwn(names,a)){tab=a;notice='';return render();}
  if(a.startsWith('cmd-')){
    const id=+a.slice(4);
    if(id>=20&&id<32&&!matchMedia('(prefers-reduced-motion:reduce)').matches){
      busy=true;notice='扬帆前往'+ports[id-20]+'…';render(0,performance.now());beep(294,370);
      setTimeout(()=>{busy=false;turn(id);},770);
    }else turn(id);
  }
});
if(saved&&new URLSearchParams(location.search).get('resume')==='1')launch(true);
else menu();
