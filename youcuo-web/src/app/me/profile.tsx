'use client';

import { resultText } from '@arcade-ranking';
import { Bookmark, Gamepad2, History, LogOut, MessagesSquare, Star, ThumbsUp, Trophy, UserRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { progressFor } from '@arcade-server/game-saves';
import type { playerCenter } from '@arcade-server/profile';
import type { ownCard } from '@arcade-server/account';
import { Share } from '@/components/ui/share';
import { PlayerAvatar } from '@/components/ui/player-avatar';
import { useFavorites } from '@/components/ui/favorites';
import { PlayerAuth } from '@/components/ui/player-auth';
import { Discover } from '@/components/games/discovery';
import { Badges } from './badges';
import { feedbackKinds, feedbackStates, localTime } from '@/lib/feedback';
import { playRequest, RankingRequestError } from '@/lib/ranking-client';
import { gameArtwork, type Game } from '@/lib/game';

type ProfileData = ReturnType<typeof playerCenter> & {card: ReturnType<typeof ownCard>;progress:ReturnType<typeof progressFor>};
type Catalog = Pick<Game, 'slug' | 'coverUrl' | 'title' | 'category'>[];

function Pager({ data, change }: { data: { page: number; pages: number }; change: (page: number) => void }) {
  if (data.pages <= 1) return null;
  return <div className="pager">
    <button className="text-link" disabled={data.page <= 1} onClick={() => change(data.page - 1)}>上一页</button>
    <span>{data.page} / {data.pages}</span>
    <button className="text-link" disabled={data.page >= data.pages} onClick={() => change(data.page + 1)}>下一页</button>
  </div>;
}

function MyCollection({ catalog }: { catalog: Catalog }) {
  const { games, player, toggle } = useFavorites();
  return <section className="glass admin-panel">
    <h2><Bookmark size={20} aria-hidden />我的收藏 <small>{games.length} 款</small></h2>
    {!player && <p>游客收藏保存在当前浏览器。登录后会合并到账号。</p>}
    {!games.length && <p>在<a href="/games" className="text-link">游戏库</a>点击书签，就可以在这里继续玩。</p>}
    <div className="collection-grid">
      {games.map(saved => {
        const g = catalog.find(g => g.slug === saved.slug);
        const cover = gameArtwork(saved.slug, g?.coverUrl);
        return <article key={saved.slug} className="my-save">
          <div className="ops-thumb" style={cover ? { backgroundImage: `url(${cover})` } : undefined}>
            {!cover && <Gamepad2 size={20} aria-hidden />}
          </div>
          {g ? <a href={`/games/${g.slug}`}><strong>{g.title}</strong><small>{g.category}</small></a>
            : <span>{saved.title} · 暂不可用</span>}
          <button className="icon-button" aria-label={'取消收藏 ' + saved.title} onClick={() => toggle(saved)}>
            <Bookmark size={17} fill="currentColor" aria-hidden />
          </button>
        </article>;
      })}
    </div>
  </section>;
}

function Records({ nickname, catalog }: { nickname: string; catalog: Catalog }) {
  const { refresh } = useFavorites();
  const [data, setData] = useState<ProfileData | null>(null);
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState(false);
  const [page, setPage] = useState(1);
  const [feedback, setFeedback] = useState(1);
  const [allRanks, setAllRanks] = useState(false);
  useEffect(() => {
    let current = true;
    function load() {
      playRequest<ProfileData>(`profile?page=${page}&feedback=${feedback}`).then(result => {
        if (!current) return;
        if (result.nickname !== nickname) { refresh(); return; }
        setData(result);
        setFailed(false);
      }).catch(e => {
        if (!current) return;
        if (e instanceof RankingRequestError && e.status === 401) refresh();
        else setFailed(true);
      });
    }
    load();
    window.addEventListener('focus', load);
    return () => { current = false; window.removeEventListener('focus', load); };
  }, [nickname, page, feedback, retry, refresh]);

  if (failed) return <><MyCollection catalog={catalog} /><p className="empty-panel" role="alert">无法读取个人记录。<button className="text-link" onClick={() => setRetry(retry + 1)}>重试</button></p></>;
  if (!data) return <><MyCollection catalog={catalog} /><p role="status">正在加载个人记录…</p></>;
  return <>
    <section className="glass player-banner compact-card">
      <PlayerAvatar nickname={nickname} avatar={data.card.avatar}/>
      <div><strong>{nickname}</strong><p>{data.card.bio || '写一段自己的游戏简介吧。'}</p>
        <small>{data.card.publicId?'主页已公开':'主页仅自己可见'}</small></div>
      <div className="studio-actions">
        {data.card.publicId && <a className="text-link" href={'/players/'+data.card.publicId}>查看主页 ↗</a>}
        <a className="button secondary compact" href="/account">账号设置</a>
      </div>
    </section>
    {data.progress.length>0 && <section className="glass admin-panel save-library" aria-labelledby="resume-title">
      <h2 id="resume-title"><Gamepad2 size={21}/> 继续游戏</h2>
      <div className="save-grid">{data.progress.map(g=>{
        const cover=gameArtwork(g.slug,catalog.find(item=>item.slug===g.slug)?.coverUrl);
        return <article key={g.slug} className="save-card">
          <div className="save-summary" style={cover?{backgroundImage:'url('+cover+')'}:undefined}>
            <div><h3>{g.title}</h3><p>{g.summary}</p></div>
            <a className="button compact" href={'/games/'+g.slug+(g.canResume?'?resume=1':'')}>{g.canResume?'继续游戏':'再玩一局'}</a>
          </div>
          <div className="save-body">
            <small>云端已保存 · {localTime(g.updated)}</small>
            {g.total>0&&<progress aria-label={g.title+'进度'} value={g.progress} max={g.total}/>}
            {g.achievements.length>0&&<div className="save-awards">{g.achievements.map(label=><span key={label}>{label}</span>)}</div>}
            {g.unlocks.length>0&&<p>已解锁　{g.unlocks.join(' · ')}</p>}
          </div>
        </article>;
      })}</div>
    </section>}
    <div id="achievement"><Badges stats={data.milestones} /></div>
    <Discover mode="recent" games={catalog} />
    {data.ratings.length>0 && <section className="glass admin-panel my-ratings">
      <h2><Star size={19} aria-hidden />我的点赞与评价 <small>{data.ratings.length} 款</small></h2>
      <div className="rating-links">{data.ratings.map(item=>
        <a key={item.slug} href={'/games/'+item.slug+'#ratings'}>
          <strong>{item.title}</strong>
          {!!item.liked && <ThumbsUp size={14} aria-label="已点赞" />}
          {item.stars && <span>{item.stars} 星{item.hidden ? ' · 已隐藏' : ''}</span>}
        </a>)}</div>
    </section>}
    <div className="my-records my-highlights">
      <MyCollection catalog={catalog} />
      <section className="glass admin-panel">
        <h2><Trophy size={20} aria-hidden />我的排名 <small>{data.ranks.length} 款</small></h2>
        {!data.ranks.length && <p>还没有当前赛制的上榜成绩。<a className="text-link" href="/games">去挑战 →</a></p>}
        <div className="rank-grid">
          {data.ranks.slice(0, allRanks ? undefined : 4).map(g => {
            const cover = gameArtwork(g.slug, catalog.find(item => item.slug === g.slug)?.coverUrl);
            const path=data.card.publicId?'/players/'+data.card.publicId+'?game='+g.slug+'&ruleset='+g.ruleset:'/games/'+g.slug;
            return <div key={g.slug} className="personal-best"><a className="rank-tile" href={`/games/${g.slug}`}
              style={cover ? { backgroundImage: `linear-gradient(90deg, #f8f6ff 10%, #f8f6fff5 44%, #f8f6ff44), url(${cover})` } : undefined}>
              <strong>{g.title}</strong>
              <div>总榜 <b>第 {g.overall.rank} 名</b> · {resultText(g,g.overall.score)}</div>
              <small>{g.week ? `本周第 ${g.week.rank} 名 · ${resultText(g,g.week.score)}` : '本周未上榜'}</small>
            </a>
            <div className="best-foot"><small>{g.casual?'休闲榜 · 未复算':'认证榜'}</small>
              <Share label="分享成绩" path={path}
                text={nickname+' 在《'+g.title+'》的'+(g.casual?'休闲榜（未复算）':'认证榜')+'获得 '+resultText(g,g.overall.score)+'，总榜第 '+g.overall.rank+' 名。'}
                note={data.card.publicId?'成绩页会随个人最佳和排名更新。':'主页尚未公开。将分享成绩文字和游戏链接，你也可以在账号设置中公开成绩页。'}/>
            </div></div>;
          })}
        </div>
        {data.ranks.length > 4 && <button className="text-link" aria-expanded={allRanks} onClick={() => setAllRanks(!allRanks)}>
          {allRanks ? '收起排名' : `查看全部 ${data.ranks.length} 款排名`}
        </button>}
        {data.ranks.length > 0 && <small>按当前赛制计算，周榜在北京时间每周一 00:00 更新。</small>}
      </section>
    </div>
    <div className="my-records">
      <section className="glass admin-panel">
        <h2><History size={20} aria-hidden />历史成绩 <small>{data.history.total} 局</small></h2>
        {!data.history.total && <p>通过榜单核验的成绩会显示在这里。</p>}
        {data.history.items.map((g, i) => <div key={i} className="record-line">
          <div>{g.hidden ? <strong>{g.title} · 已下架</strong> : <a className="text-link" href={`/games/${g.slug}`}>{g.title}</a>}
            <small>{localTime(g.at)} · {g.ruleset}{g.casual?' · 休闲榜':''}</small></div>
          <b>{resultText(g,g.score)}</b>
        </div>)}
        <Pager data={data.history} change={setPage} />
      </section>
      <section className="glass admin-panel" id="feedback">
        <h2><MessagesSquare size={20} aria-hidden />我的反馈 <small>{data.feedback.total} 条</small></h2>
        {!data.feedback.total && <p>在游戏页选择「报错与建议」，就能给管理员留言。</p>}
        {data.feedback.items.map(f => <article key={f.id} className="feedback-note">
          <div className="feedback-title"><span className="state-tag" data-state={f.status}>{feedbackStates[f.status]}</span>
            <strong>#{f.id} · {f.title}</strong></div>
          <small>{feedbackKinds[f.kind]} · {localTime(f.created)}</small>
          <p className="message-copy">{f.content}</p>
          {f.reply && <div className="operator-reply"><strong>管理员回复</strong><p className="message-copy">{f.reply}</p></div>}
        </article>)}
        <Pager data={data.feedback} change={setFeedback} />
      </section>
    </div>
  </>;
}

export function Profile({ catalog }: { catalog: Catalog }) {
  const { player, ready, refresh, error } = useFavorites();
  const [notice, setNotice] = useState('');
  useEffect(()=>{
    if (new URLSearchParams(location.search).get('changed')==='1') {
      setNotice('口令已修改，所有设备已退出。请用新口令登录，记得重新生成恢复码。');
      history.replaceState(history.state,'','/me');
    }
  },[]);
  async function logout() {
    try {
      await playRequest('logout', {});
      setNotice('');
      refresh();
    } catch { setNotice('暂时无法退出，请稍后重试。'); }
  }

  return <div className="tools-stack">
    <header className="profile-header">
      <div className="profile-icon"><UserRound size={28} aria-hidden /></div>
      <div><h1>个人中心</h1><p>{player?.nickname ?? '登录后查看成绩、排名和反馈进度'}</p></div>
      {player && <a href="/messages" className="text-link">查看消息</a>}
      {player && <button className="button secondary compact" onClick={logout}><LogOut size={15} aria-hidden />退出登录</button>}
    </header>
    {notice && <p role="status">{notice}</p>}
    {!ready ? <p role="status">正在读取账号…</p> : player ?
      <Records key={player.nickname} nickname={player.nickname} catalog={catalog} />
    : error ? <button className="button secondary" onClick={refresh}>重新连接</button> : <div className="my-records">
      <section className="admin-panel glass player-auth"><PlayerAuth /></section>
      <MyCollection catalog={catalog} />
    </div>}
  </div>;
}
