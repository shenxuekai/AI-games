'use client';

import { Award, CheckCheck, MessageSquareText, RefreshCw, ShieldCheck, Trophy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { inbox } from '@arcade-server/inbox';
import { PlayerAuth } from '@/components/ui/player-auth';
import { useFavorites } from '@/components/ui/favorites';
import { localTime } from '@/lib/feedback';
import { playRequest, RankingRequestError } from '@/lib/ranking-client';

type Inbox=ReturnType<typeof inbox>;
const kindInfo={moderation:['管理通知',ShieldCheck],feedback:['反馈回复',MessageSquareText],achievement:['成就解锁',Award],rank:['总榜动态',Trophy]} as const;

function PrivateMessages({name}:{name:string}) {
  const {refresh}=useFavorites();
  const [data,setData]=useState<Inbox | null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const request=useRef(0);

  async function load(page:number,change?:{action:'through'|'one';id:number}) {
    const seq=++request.current;
    setBusy(true);
    setError('');
    try {
      const value=await playRequest<Inbox>('messages?page='+page,change?{...change,page,nickname:name}:undefined);
      if (request.current!==seq) return;
      if (value.nickname!==name) {setData(null);refresh();return;}
      setData(value);
      if (change) window.dispatchEvent(new Event('inbox-read'));
    } catch(e) {
      if (request.current!==seq) return;
      if (e instanceof RankingRequestError && (e.status===401 || e.status===409)) {setData(null);refresh();}
      setError(e instanceof Error?e.message:'消息读取失败，请重试。');
    } finally { if (seq===request.current) setBusy(false); }
  }

  useEffect(()=>{
    void load(1);
    return ()=>{request.current++;};
  },[name]);

  return <>
    <div className="inbox-toolbar">
      <strong>{data?data.unread+' 条未读 · 共 '+data.total+' 条':'正在读取消息…'}</strong>
      <button type="button" className="icon-button" disabled={busy} aria-label="刷新消息" onClick={()=>load(1)}><RefreshCw size={16} /></button>
      <button type="button" disabled={busy || !data?.unread} className="button secondary compact"
        onClick={()=>data && load(data.page,{action:'through',id:data.latest})}><CheckCheck size={17} aria-hidden />全部已读</button>
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="social-feed">
      {data && !data.total && <div className="empty-panel"><p>还没有消息。成就解锁、总榜名次变化、管理通知和管理员回复都会出现在这里。</p>
        <a href="/games" className="text-link">去游戏库逛逛 →</a></div>}
      {data?.items.map(item=>{
        const [label,Icon]=kindInfo[item.kind];
        const link=item.kind==='moderation'?null:item.kind==='rank'?(item.slug?'/games/'+item.slug:null):'/me#'+item.kind;
        return <article className="glass feed-row" data-kind={item.kind} data-unread={!item.read} key={item.id}>
          <div className="feed-icon"><Icon size={21} aria-hidden /></div>
          <div><small>{label} · {localTime(item.at)}{item.read?'':' · 未读'}</small>
            <h2>{item.title}</h2><p className="message-copy">{item.content}</p>
            <div className="feed-actions">
              {link && <a className="text-link" href={link}>{item.kind==='rank'?'查看榜单':item.kind==='achievement'?'查看成就':'我的反馈'} ↗</a>}
              {!item.read && <button type="button" disabled={busy} className="text-link" onClick={()=>load(data.page,{action:'one',id:item.id})}>标为已读</button>}
            </div>
          </div>
        </article>;
      })}
    </div>
    {data && data.pages>1 && <nav className="pager" aria-label="消息翻页">
      <button type="button" className="text-link" disabled={busy || data.page===1} onClick={()=>load(data.page-1)}>上一页</button>
      <span>{data.page} / {data.pages}</span>
      <button type="button" className="text-link" disabled={busy || data.page===data.pages} onClick={()=>load(data.page+1)}>下一页</button>
    </nav>}
  </>;
}

export function Messages() {
  const {ready,player}=useFavorites();
  return <>
    <header className="page-heading"><h1>消息中心</h1><a className="text-link" href="/news">查看网站公告与版本更新 ↗</a></header>
    {!ready?<p>正在读取账号…</p>:player?<PrivateMessages key={player.nickname} name={player.nickname}/>:
      <section className="glass admin-panel player-auth inbox-auth">
        <p>登录后查看你的反馈回复、成就和排名动态。</p><PlayerAuth />
      </section>}
  </>;
}
