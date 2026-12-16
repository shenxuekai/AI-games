'use client';

import { Bell } from 'lucide-react';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useFavorites } from '@/components/ui/favorites';
import { TransitionLink } from '@/animations/route-motion';
import { playRequest, RankingRequestError } from '@/lib/ranking-client';

export function MessageBell() {
  const {player,refresh}=useFavorites();
  const name=player?.nickname;
  const path=usePathname();
  const [info,setInfo]=useState<{nickname:string;unread:number} | null>(null);
  useEffect(()=>{
    if (!name) {setInfo(null);return;}
    let sequence=0;
    function load() {
      if (document.hidden) return;
      const current=++sequence;
      playRequest<{nickname:string;unread:number}>('messages?summary=1').then(result=>{
        if (current!==sequence) return;
        if (result.nickname!==name) {setInfo(null);refresh();return;}
        setInfo(result);
      }).catch(error=>{
        if (current===sequence && error instanceof RankingRequestError && error.status===401) {
          setInfo(null);
          refresh();
        }
      });
    }
    load();
    const interval=window.setInterval(load,45000);
    const events=['focus','arcade-accepted','inbox-read'];
    events.forEach(e=>window.addEventListener(e,load));
    document.addEventListener('visibilitychange',load);
    return ()=>{
      sequence++;
      window.clearInterval(interval);
      events.forEach(e=>window.removeEventListener(e,load));
      document.removeEventListener('visibilitychange',load);
    };
  },[name,path,refresh]);
  const n=info && info.nickname===name?info.unread:0;
  return <TransitionLink href="/messages" className="icon-button message-bell" aria-label="消息中心"
    title={n?n+' 条未读消息':'消息中心'} aria-current={path==='/messages'?'page':undefined} prefetch={false}>
    <Bell size={18} aria-hidden />{n>0 && <b aria-live="polite">{n>99?'99+':n}</b>}
  </TransitionLink>;
}
