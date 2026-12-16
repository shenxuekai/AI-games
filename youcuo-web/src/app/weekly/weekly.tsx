'use client';

import { resultText, usesEchoScore } from '@arcade-ranking';
import { useEffect, useState } from 'react';
import { Clock3, Play, Trophy } from 'lucide-react';
import type { weekly } from '@arcade-server/editorial';
import { TransitionLink } from '@/animations/route-motion';
import { gameArtwork } from '@/lib/game';
import { playRequest } from '@/lib/ranking-client';

type EventData=ReturnType<typeof weekly>;
function remaining(ms:number) {
  if (ms<=0) return '本期已结束，正在更新';
  const minutes=Math.ceil(ms/60000);
  return '剩余 '+Math.floor(minutes/1440)+' 天 '+Math.floor(minutes%1440/60)+' 小时 '+(minutes%60)+' 分';
}

export function Weekly({initial,covers}:{initial:EventData;covers:Record<string,string|null>}) {
  const [event,setEvent]=useState(initial);
  const [elapsed,setElapsed]=useState(0);
  const [offline,setOffline]=useState(false);
  useEffect(()=>{
    let cancelled=false,busy=false;
    let last=Date.now(),end=0;
    async function refresh() {
      if (busy||document.hidden) return;
      busy=true;
      try {
        const {event}=await playRequest<{event:EventData}>('weekly');
        if (cancelled) return;
        last=Date.now();
        end=event?last+event.end-event.now:0;
        setElapsed(0);
        setEvent(event);
        setOffline(false);
      } catch {
        if (!cancelled) setOffline(true);
      } finally { busy=false; }
    }
    void refresh();
    const timer=window.setInterval(()=>{
      setElapsed(Date.now()-last);
      if (end && Date.now()>=end) { end=0; void refresh(); }
    },1000);
    const update=window.setInterval(refresh,60000);
    window.addEventListener('focus',refresh);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{
      cancelled=true;
      clearInterval(timer);
      clearInterval(update);
      window.removeEventListener('focus',refresh);
      document.removeEventListener('visibilitychange',refresh);
    };
  },[]);
  const art=event && gameArtwork(event.slug,covers[event.slug]);
  return <section className="wrap inner-page weekly-page">
    <header className="page-heading"><h1>每周挑战赛</h1><p>每周一 00:00（北京时间）换周。登录后提交有效成绩，自动计入本周排名。</p></header>
    {offline && <p role="status">暂时无法更新排名，恢复连接后将自动刷新。</p>}
    {!event?<p className="empty-panel">本周暂无可挑战的游戏。</p>:<>
      <div className="weekly-cover" style={art?{backgroundImage:'url('+art+')'}:undefined}>
        <div>
          <strong><Clock3 size={17}/>{remaining(event.end-event.now-elapsed)}</strong>
          <h2>{event.title}</h2>
          <p>{usesEchoScore(event)?'先比通关数，再比更少分身和更短用时':<>按{event.unit}数排名，{event.order==='asc'?'越少越好':'越多越好'}</>} · 每人取最佳成绩</p>
          {event.end>event.now+elapsed && <TransitionLink className="button primary" href={'/games/'+event.slug}><Play size={17} fill="currentColor"/>开始挑战</TransitionLink>}
        </div>
      </div>
      <section className="weekly-board glass">
        <header><h2><Trophy size={22}/>本周前十</h2><span>{event.participants} 人参赛</span></header>
        <p className="weekly-mine">{event.mine?'我的本周最佳 · '+resultText(event,event.mine.score)+' · 第 '+event.mine.rank+' 名':
          event.nickname?'本周还没有成绩，来挑战一次吧。':'游客也能试玩，登录后可提交成绩并查看自己的名次。'}</p>
        {event.entries.length?<ol>{event.entries.map((entry,i)=><li key={i} data-mine={entry.isMine}>
          <b>{entry.rank}</b>
          {entry.publicId?<a className="player-link" href={'/players/'+entry.publicId}>{entry.name}</a>:<span>{entry.name}</span>}
          <strong>{resultText(event,entry.score)}</strong>
        </li>)}</ol>:<p>还没有人上榜，来拿本周首个名次。</p>}
      </section>
    </>}
  </section>;
}
