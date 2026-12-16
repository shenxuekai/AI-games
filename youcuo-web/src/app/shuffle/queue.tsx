'use client';

import { ArrowDown, ArrowLeft, ArrowUp, ArrowUpDown, ExternalLink } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { TransitionLink } from '@/animations/route-motion';
import { GamePlayer } from '@/components/games/player';
import { RankedPlay } from '@/components/games/ranked-play';
import { SaveGame } from '@/components/ui/favorites';
import type { Game } from '@/lib/game';
import { shuffle } from './deck';

type Props={initial:Game[];play:boolean;list?:{id:string;title:string}};
export function Queue({initial,play,list}:Props) {
  const [queue,setQueue]=useState({deck:initial,index:0,auto:play});
  const {deck,index,auto}=queue;
  const game=deck[index],size=initial.length;
  const start=useRef<{x:number;y:number;id:number}|null>(null);
  const main=useRef<HTMLElement>(null);

  const move=useCallback((step:number)=>{
    if (size<2 || index+step<0 || document.querySelector('dialog[open]') || document.fullscreenElement ||
      main.current?.querySelector('[data-expanded]')) return;
    if (index+step===deck.length) {
      // Keep the previous cycle for backtracking, without growing the queue indefinitely.
      const next=list?initial:shuffle(initial,game.slug);
      setQueue({deck:deck.slice(-size).concat(next),index:size,auto:true});
    } else setQueue({deck,index:index+step,auto:true});
    if (main.current && main.current.getBoundingClientRect().top<0) main.current.scrollIntoView({block:'start'});
  },[deck,index,size,game.slug,initial,list]);
  useEffect(()=>{
    function handle(event:KeyboardEvent) {
      if (event.defaultPrevented||event.repeat||event.altKey||event.metaKey||event.ctrlKey||
        (event.target instanceof HTMLElement && event.target.closest('input,textarea,select,[contenteditable],dialog'))) return;
      if (event.key==='ArrowDown'||event.key==='ArrowUp') {
        event.preventDefault();
        move(event.key==='ArrowDown'?1:-1);
      }
    }
    window.addEventListener('keydown',handle);
    return ()=>window.removeEventListener('keydown',handle);
  },[move]);
  function release(e:PointerEvent) {
    const from=start.current;
    start.current=null;
    if (!from||from.id!==e.pointerId) return;
    const dy=e.clientY-from.y;
    if (Math.abs(dy)>38 && Math.abs(dy)>Math.abs(e.clientX-from.x)) {
      // Finish the touch sequence before replacing the captured element.
      e.currentTarget.releasePointerCapture(e.pointerId);
      requestAnimationFrame(()=>move(dy<0?1:-1));
    }
  }
  const controls=size>1 && <div className="queue-controls" role="group" aria-label="切换游戏">
    <button type="button" disabled={!index} onClick={()=>move(-1)}><ArrowUp size={17}/>上一款</button>
    <span className="swipe-lane" onPointerDown={e=>{
      if (!e.isPrimary || e.button!==0) return;
      start.current={x:e.clientX,y:e.clientY,id:e.pointerId};
      e.currentTarget.setPointerCapture(e.pointerId);
    }} onPointerCancel={()=>{start.current=null;}} onPointerUp={release}>
      <ArrowUpDown size={17}/>在这里上下滑动
    </span>
    <button type="button" onClick={()=>move(1)}>下一款<ArrowDown size={17}/></button>
  </div>;
  const options={game,autoPlay:auto,controls};
  const rules=<section className="glass game-rules"><h2>怎么玩</h2><p>{game.instructions}</p>
    <TransitionLink className="text-link" href={'/games/'+game.slug}>游戏详情与评价 <ExternalLink size={15}/></TransitionLink></section>;

  return <section className="wrap inner-page queue-page" ref={main}>
    <div className="queue-caption">
      <TransitionLink className="text-link" href={list?'/collections/'+list.id:'/games'}>
        <ArrowLeft size={16}/>{list?.title??'随心连玩'}
      </TransitionLink>
      <span>{index%size+1} / {size}</span>
    </div>
    <header className="queue-heading">
      <h1 aria-live="polite">{game.title}</h1>
      <SaveGame game={game}/>
    </header>
    {game.rankedVersion && game.ranking?
      <RankedPlay key={game.versionId} {...options} version={game.rankedVersion} rules={game.ranking}>{rules}</RankedPlay>:
      <div className="play-layout"><GamePlayer key={game.versionId} {...options}/>{rules}</div>}
    <p className="visit-info">切换游戏将结束当前对局。结算后可以登录提交成绩，重开会覆盖该游戏待提交的成绩。</p>
  </section>;
}
