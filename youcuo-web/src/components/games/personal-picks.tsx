'use client';

import { useEffect, useState } from 'react';
import { ArrowUpRight, Gamepad2, Shuffle, Sparkles } from 'lucide-react';
import { useFavorites } from '@/components/ui/favorites';
import { gameArtwork, type Game } from '@/lib/game';
import { playRequest, RankingRequestError } from '@/lib/ranking-client';
import type { preferences } from '@arcade-server/preferences';
import { pickList } from '@arcade-server/pick-list.mjs';
import { guestHistory } from './discovery';
import { GameCard } from './game-card';

type Info=ReturnType<typeof preferences>;
export function PersonalPicks({games,compact=false}:{games:Game[];compact?:boolean}) {
  const {player,games:saved,ready,refresh}=useFavorites();
  const nickname=player?.nickname ?? '';
  const [data,setData]=useState<Info|null>(null);
  const [failed,setFailed]=useState(false);
  const [offset,setOffset]=useState(0);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    if (!ready) return;
    let seq=0;
    setOffset(0);
    function load(){
      const job=++seq;
      setFailed(false);
      if (!nickname) {
        setData({nickname:'',signals:guestHistory().map(slug=>({slug,plays:1,stars:0,liked:0}))});
        return;
      }
      playRequest<Info>('preferences').then(result=>{
        if (job!==seq) return;
        if (result.nickname!==nickname) {setData(null);refresh();return;}
        setData(result);
      }).catch(e=>{
        if (job!==seq) return;
        setFailed(true);
        if (e instanceof RankingRequestError && e.status===401) refresh();
      });
    }
    load();
    window.addEventListener('focus',load);
    return ()=>{seq++;window.removeEventListener('focus',load);};
  },[nickname,ready,refresh,retry]);

  if (failed) return compact?null:<p className="empty-panel">暂时无法读取推荐。<button type="button" className="text-link" onClick={()=>setRetry(n=>n+1)}>重试</button></p>;
  if (!data || data.nickname!==nickname) return compact?null:<p role="status">正在准备推荐…</p>;
  const {items,personal}=pickList(games,data.signals,saved.map(g=>g.slug));
  const hint=personal ? (nickname?'按游玩、收藏、点赞和评分，优先推荐没玩过的游戏。':'根据本机最近玩过和收藏的游戏推荐。')
    : '先按综合表现推荐。玩过或收藏喜欢的游戏后，推荐会更贴近你的兴趣。';
  if (!compact) return <>
    <p className="personal-hint">{hint}</p>
    {items.length?<div className="game-grid" aria-label="为你推荐">{items.map(({game,reason})=>
      <div className="pick-grid-item" key={game.slug}><GameCard game={game} />
        {personal && <small><Sparkles size={14} aria-hidden />{reason}</small>}</div>)}</div>
      : <p className="empty-panel">暂时没有合适的推荐。<a className="text-link" href="/games">看看全部游戏</a></p>}
  </>;
  if (!personal || !items.length) return null;
  const start=offset%items.length;
  const group=[...items.slice(start),...items.slice(0,start)].slice(0,4);
  return <section className="personal-shelf" aria-label="为你推荐">
    <header><h2><Sparkles size={20} aria-hidden />为你推荐</h2>
      {items.length>4 && <button type="button" className="text-link" onClick={()=>setOffset(n=>n+4)}><Shuffle size={15} aria-hidden />换一组</button>}
      <a href="/games?sort=personal" className="text-link">更多<ArrowUpRight size={16} aria-hidden /></a>
    </header>
    <div className="pick-row">{group.map(({game,reason})=>{
      const url=gameArtwork(game.slug,game.coverUrl);
      return <a className="glass" href={'/games/'+game.slug} key={game.slug}>
        <div style={url?{backgroundImage:'url('+url+')'}:undefined}>{!url && <Gamepad2 size={27} aria-hidden/>}</div>
        <strong>{game.title}</strong><small>{reason}</small>
      </a>;
    })}</div>
  </section>;
}
