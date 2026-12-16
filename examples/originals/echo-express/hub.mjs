import {button as btn} from './runtime.mjs';
import {take} from './engine.mjs';
import {stars,skins,canWear,thresholds,maps,totalStars,hidden,rating,label,dayNumber,dailyLevel,echoGrowth} from './progress.mjs';
export const pretty=(n,record)=>{
  const {echoes,total}=take(maps[n],record);
  return echoes+' 影 · '+(total/5).toFixed(1)+' 秒';
};
export const back=()=>btn('home','‹ 首页');
export function hub(g,screen,duel){
  const day=dayNumber(),n=dailyLevel(day),daily=g.daily?.day===day?g.daily.path:null;
  const total=totalStars(g);
  const panel=(title,body)=>'<section><header>'+back()+'<b>'+title+'</b><strong>★ '+total+'</strong></header>'+body+'</section>';
  if(screen==='skins'){
    const {achievements}=echoGrowth(g);
    return panel('更衣室','<div class="suits">'+skins.map(([title,limit,color,trim],i)=>{
      const owned=canWear(g,i);
      return btn('wear-'+i,'<i style="--suit:'+color+';--trim:'+trim+'"></i>'+title+
        '<span>'+(g.suit===i?'使用中':owned?'换装':limit===-1?'找到信箱':limit+' 星')+'</span>',g.suit===i?'selected':'',!owned);
    }).join('')+'</div><p>已获徽章 · '+(achievements.join(' / ')||'完成一次配送即可获得')+'</p>'+
    '<p>彩蛋线索 · 第一关右下角有封信，取信后完成配送。</p>');
  }
  if(screen==='hidden'){
    return panel('隐藏专线','<p>收集主线星星，解锁六张新地图。</p><div class="suits">'+hidden.map((title,i)=>{
      const locked=total<thresholds[i];
      return btn('bonus-'+i,title+'<span>'+(locked?thresholds[i]+' 星开启':stars(rating(i+60,g.bonus[i])))+'</span>',locked?'':'selected',locked);
    }).join('')+'</div><p>挑战模式独立记录，不影响主线排名。</p>');
  }
  if(screen==='daily'){
    return panel('每日挑战','<p class="signal">'+new Date(day*86400000).toISOString().slice(0,10)+'　/　北京时间零点刷新</p>'+
      '<h2>限时专送 · '+label(n)+'</h2><p>每日开放一张主线地图，无需解锁。今日最佳仅在挑战模式记录。</p>'+
      '<h3 class="signal">'+(daily?stars(rating(n,daily))+'　'+pretty(n,daily):'今天还没签收')+'</h3>'+
      '<div class="actions">'+btn('today',daily?'再挑战':'开始挑战','prime')+(daily?btn('today-replay','回看最佳'):'')+'</div>');
  }
  if(screen==='friend'){
    return panel('好友挑战','<p>在结算页生成挑战码发给朋友。粘贴对方的挑战码，先看路线或直接比一局。</p>'+
      '<textarea id="code" aria-label="好友挑战码" maxlength="460" placeholder="粘贴 ES1- 开头的挑战码" spellcheck="false"></textarea>'+
      '<p id="invalid" role="alert"></p><div class="actions">'+btn('decode','读取挑战','prime')+'</div>');
  }
  return panel('好友挑战 · '+label(duel.n),'<p class="signal">对手成绩</p><h2>'+pretty(duel.n,duel.path)+'</h2>'+
    '<p>先比谁用的分身少，再比谁用时短。好友对局不会改动主线进度。</p>'+
    '<div class="actions">'+btn('duel','挑战好友','prime')+btn('duel-replay','对手回放')+btn('friend','换个挑战')+'</div>');
}
