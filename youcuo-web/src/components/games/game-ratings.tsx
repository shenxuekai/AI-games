'use client';
import { ReportButton } from '@/components/ui/report';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { MessageSquareText, Star, ThumbsUp } from 'lucide-react';
import type { ratings } from '@arcade-server/ratings';
import type { Game } from '@/lib/game';
import { localTime } from '@/lib/feedback';
import { playRequest, RankingRequestError } from '@/lib/ranking-client';
import { PlayerAuth } from '../ui/player-auth';
import { useFavorites } from '../ui/favorites';

type Ratings = ReturnType<typeof ratings>;
type Change = {action:'like'; liked:boolean} | {action:'rate'; stars:number; content:string} | {action:'delete'};
const levels = [1, 2, 3, 4, 5];
const names = ['点亮星星打分', '不太喜欢', '有待改进', '还不错', '很好玩', '强烈推荐'];

function Stars({ stars }:{stars:number}) {
  return <span className="star-strip" role="img" aria-label={stars+' 星'}>
    {levels.map(i=><span key={i}>
      <Star size={15} aria-hidden fill="currentColor" />
      {stars>i-1 && <Star size={15} aria-hidden fill="currentColor" data-lit
        style={{clipPath:'inset(0 '+Math.max(0,(i-stars)*100)+'% 0 0)'}} />}
    </span>)}
  </span>;
}

function Score({data}:{data:Ratings}) {
  return <div className="star-summary">
    <div>
      <strong>{data.average?.toFixed(1) ?? '—'}</strong>
      <Stars stars={Number((data.average ?? 0).toFixed(1))} />
      <small>{data.votes ? data.votes+' 人评分' : '还没有评分'}</small>
    </div>
    <div className="star-bars" aria-label="评分分布">
      {levels.slice().reverse().map(i=><div key={i} aria-label={i+' 星，'+data.distribution[i-1]+' 人'}>
        {i}<Star size={12} fill="currentColor" aria-hidden />
        <div><i style={{ width: (data.distribution[i-1]*100/(data.votes||1))+'%' }} /></div>
        <span>{data.distribution[i-1]}</span>
      </div>)}
    </div>
  </div>;
}

type Draft = { stars:number; text:string };

function Editor({data, busy, change, login, draft}:{
  data:Ratings; busy:boolean; change:(intent:Change)=>void; login:(draft:Draft)=>void; draft?:Draft;
}) {
  const { mine } = data;
  const [editing, setEditing] = useState(!mine);
  const [deleting, setDeleting] = useState(false);
  const [stars,setStars] = useState(mine?.stars ?? draft?.stars ?? 0);
  const [hover,setHover] = useState(0);
  const [text,setText] = useState(mine?.content ?? draft?.text ?? '');
  if (mine && !editing) return <div className="star-compose">
    <div className="rating-tools"><strong>我的评价</strong><Stars stars={mine.stars} />
      <small>{mine.hidden ? '已被管理员隐藏' : localTime(mine.at)}</small></div>
    {mine.content && <p className="message-copy">{mine.content}</p>}
    <div className="rating-tools">
      {deleting ? <>
        <span>确定删除评分和短评？</span>
        <button type="button" disabled={busy} className="text-link" onClick={()=>setDeleting(false)}>取消</button>
        <button type="button" disabled={busy} className="button secondary compact" onClick={()=>change({action:'delete'})}>确认删除</button>
      </> : <>
        <button type="button" disabled={busy} className="button secondary compact" onClick={()=>setEditing(true)}>修改评价</button>
        <button type="button" disabled={busy} className="text-link" onClick={()=>setDeleting(true)}>删除评价</button>
      </>}
    </div>
  </div>;

  return <form className="star-compose" onSubmit={event=>{
    event.preventDefault();
    if (!data.nickname) return login({stars,text});
    if (stars) change({action:'rate',stars,content:text});
  }}>
    <div className="rating-tools">
      <strong>{mine ? '修改评价' : '我来评分'}</strong>
      <div className="star-picker" role="radiogroup" aria-label="我的评分" onMouseLeave={()=>setHover(0)}>
        {levels.map(i=><label key={i} onMouseEnter={()=>setHover(i)}>
          <input type="radio" name="stars" aria-label={i+' 星'} checked={stars===i} value={i} disabled={busy}
            onChange={()=>{setStars(i);setHover(0);}} />
          <Star size={25} fill="currentColor" data-lit={(hover||stars)>=i} aria-hidden />
        </label>)}
      </div>
      <small aria-live="polite">{names[hover||stars]}</small>
    </div>
    <textarea aria-label="游戏短评" placeholder="哪里好玩？有什么想对其他玩家说的？（选填）" rows={2} maxLength={300}
      disabled={busy} value={text} onChange={event=>setText(event.target.value)} />
    <div className="rating-tools">
      <small>{mine?.hidden ? '修改后仍需管理员恢复展示' : '短评会公开显示昵称'} · {text.length}/300</small>
      {mine && <button type="button" disabled={busy} className="text-link" onClick={()=>{
        setText(mine.content);setStars(mine.stars);setEditing(false);
      }}>取消</button>}
      <button className="button primary compact" disabled={busy || (!!data.nickname && !stars)}>
        {!data.nickname ? '登录后评价' : mine ? '保存修改' : '发布评价'}
      </button>
    </div>
  </form>;
}

export function GameRatings({game}:{game:Game}) {
  const { player, ready, refresh } = useFavorites();
  const nickname = player?.nickname ?? null;
  const dialog = useRef<HTMLDialogElement>(null);
  const [loginKey,setLoginKey] = useState(0);
  const loginIntent = useRef<'like'|'rate'>('rate');
  const resumeLike = useRef<string | null>(null);
  const pendingDraft = useRef<Draft | undefined>(undefined);
  const [draft,setDraft] = useState<(Draft & {owner:string}) | null>(null);
  const router = useRouter();
  const [data,setData] = useState<Ratings|null>(null);
  const [page,setPage] = useState(1);
  const [notice,setNotice] = useState('');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [retry,setRetry] = useState(0);
  const sequence = useRef(0);
  const current = data?.nickname === nickname ? data : null;

  useEffect(()=>{
    if (!ready) return;
    const seq = ++sequence.current;
    setBusy(true);
    setError('');
    setNotice('');
    playRequest<Ratings>('ratings?game='+encodeURIComponent(game.slug)+'&page='+page).then(result=>{
      if (seq!==sequence.current) return;
      if (result.nickname !== nickname) { refresh(); return; }
      setData(result);
      // Resume only an explicit like, never publish a guest's draft automatically.
      if (nickname && resumeLike.current===nickname) {
        resumeLike.current=null;
        if (!result.liked) void save({action:'like',liked:true},result);
      }
    }).catch(e=>{
      if (seq===sequence.current) setError(e.message);
    }).finally(()=>{if (seq===sequence.current) setBusy(false);});
    return ()=>{sequence.current++;};
  },[game.slug,nickname,page,ready,retry,refresh]);

  function login(action:'like'|'rate', writing?: Draft) {
    pendingDraft.current=writing;
    loginIntent.current=action;
    setLoginKey(n=>n+1);
    dialog.current?.showModal();
  }

  async function save(intent:Change, source:Ratings) {
    if (!source.nickname) return login(intent.action==='like' ? 'like' : 'rate');
    const seq=++sequence.current;
    setError('');
    setBusy(true);
    setNotice('');
    try {
      const result=await playRequest<Ratings>('ratings',{
        ...intent, game:game.slug, nickname:source.nickname,
        revision:source.mine?.revision ?? null, page:source.comments.page,
      });
      if (seq!==sequence.current) return;
      setData(result);
      setPage(result.comments.page);
      if (intent.action!=='like') setDraft(null);
      setNotice(intent.action==='delete'?'评价已删除':intent.action==='like'?'':result.mine?.hidden?'已保存，当前评价已隐藏':'评价已保存');
      router.refresh();
    } catch(e) {
      if (seq!==sequence.current) return;
      if (e instanceof RankingRequestError && [401,409].includes(e.status)) refresh();
      setError(e instanceof Error ? e.message : '操作失败，请重试。');
    } finally { if (seq===sequence.current) setBusy(false); }
  }

  return <section className="glass rating-panel" id="ratings" aria-labelledby="ratings-title">
    <header><h2 id="ratings-title"><MessageSquareText size={22} aria-hidden />玩家评价</h2>
      <button className="button like-game" aria-pressed={!!current?.liked} aria-label={current?.liked?'取消点赞':'点赞游戏'}
        disabled={!current || busy} type="button" onClick={()=>current && save({action:'like',liked:!current.liked},current)}>
        <ThumbsUp size={17} fill={current?.liked?'currentColor':'none'} aria-hidden />
        {current?.liked?'已赞':'点赞'} <b>{current?.likes ?? game.community?.likes ?? 0}</b>
      </button>
    </header>
    {error && <p className="form-error" role="alert">{error} <button className="text-link" type="button" onClick={()=>setRetry(n=>n+1)}>重新读取</button></p>}
    {notice && <p className="rating-notice" role="status">{notice}</p>}
    {current ? <>
      <div className="rating-main">
        <Score data={current} />
        <Editor key={current.mine?.revision ?? 'new'} data={current} busy={busy} login={writing=>login('rate',writing)}
          draft={draft?.owner===nickname ? draft : undefined} change={intent=>save(intent,current)} />
      </div>
      <div className="public-reviews">
        <h3>玩家短评 <small>{current.comments.total}</small></h3>
        {!current.comments.total && <p>还没有短评，来分享你的第一印象吧。</p>}
        {current.comments.items.map(item=><article key={item.nickname}>
          <div className="rating-avatar" aria-hidden>{Array.from(item.nickname)[0]}</div>
          <div><div className="rating-tools"><strong>{item.nickname}</strong><Stars stars={item.stars} />
            <small>{localTime(item.at)}</small>
            <ReportButton subject={{source:'review',name:item.nickname,at:item.at,game:game.slug}}/></div>
            <p className="message-copy">{item.content}</p>
          </div>
        </article>)}
        {current.comments.pages>1 && <nav className="pager" aria-label="短评翻页">
          <button className="text-link" type="button" disabled={busy || current.comments.page<=1} onClick={()=>setPage(current.comments.page-1)}>上一页</button>
          <span>{current.comments.page} / {current.comments.pages}</span>
          <button className="text-link" type="button" disabled={busy || current.comments.page>=current.comments.pages} onClick={()=>setPage(current.comments.page+1)}>下一页</button>
        </nav>}
      </div>
    </> : !error && <p role="status">正在读取玩家评价…</p>}
    <dialog className="nav-dialog player-auth" ref={dialog} aria-labelledby="rating-login-title">
      <PlayerAuth key={loginKey} titleId="rating-login-title" close={()=>dialog.current?.close()}
        onSuccess={p=>{
          resumeLike.current=loginIntent.current==='like'?p.nickname:null;
          setDraft(pendingDraft.current ? {...pendingDraft.current,owner:p.nickname} : null);
        }} />
    </dialog>
  </section>;
}
