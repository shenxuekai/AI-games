'use client';

import { useState } from 'react';
import { Activity, ArrowDown, ArrowUp, Timer, DoorOpen, Flag, Gauge } from 'lucide-react';
import type { Dashboard } from '@arcade-server/dashboard';
import { gameArtwork } from '@/lib/game';

type Row = Dashboard['visits']['games'][number];
const ratio = (n: number, d: number) => d ? n / d : -1;
const pct = (n: number, d: number) => d ? +(n * 100 / d).toFixed(1) + '%' : '—';
const duration = (ms: number) => {
  if (ms < 1000) return ms ? '<1 秒' : '0 秒';
  const s = Math.floor(ms / 1000);
  return s < 60 ? s + ' 秒' : s < 3600 ? Math.floor(s / 60) + ' 分 ' + s % 60 + ' 秒'
    : Math.floor(s / 3600) + ' 小时 ' + Math.floor(s / 60) % 60 + ' 分';
};
const latency = (ms: number) => ms >= 1000 ? (ms/1000).toFixed(2) + ' 秒' : ms + ' ms';
const columns = {
  play: [
    ['游玩时长', (g:Row)=>g.duration, (g:Row)=>duration(g.duration)],
    ['平均每次', (g:Row)=>ratio(g.duration,g.played), (g:Row)=>g.played?duration(g.duration/g.played):'—'],
    ['快速退出', (g:Row)=>g.quick, (g:Row)=>g.quick+' / '+g.exits],
    ['快退率', (g:Row)=>ratio(g.quick,g.exits), (g:Row)=>pct(g.quick,g.exits)],
    ['开局后快退', (g:Row)=>g.quickStarted, (g:Row)=>g.quickStarted],
    ['未开局', (g:Row)=>g.noStart, (g:Row)=>g.noStart],
    ['中途退出', (g:Row)=>g.unfinished, (g:Row)=>g.unfinished],
    ['完成 / 开局', (g:Row)=>g.finishes, (g:Row)=>g.starts ? g.finishes+' / '+g.starts : '—'],
    ['完成率', (g:Row)=>ratio(g.finishes,g.starts), (g:Row)=>pct(g.finishes,g.starts)],
  ],
  load: [
    ['打开次数', (g:Row)=>g.opens, (g:Row)=>g.opens],
    ['成功就绪', (g:Row)=>g.ready, (g:Row)=>g.ready],
    ['加载失败', (g:Row)=>g.failed, (g:Row)=>g.failed],
    ['失败率', (g:Row)=>ratio(g.failed,g.failed+g.ready), (g:Row)=>pct(g.failed,g.failed+g.ready)],
    ['加载中退出', (g:Row)=>g.abandoned, (g:Row)=>g.abandoned],
    ['平均加载', (g:Row)=>g.ready?g.avgLoad:-1, (g:Row)=>g.ready?latency(g.avgLoad):'—'],
    ['P95 加载', (g:Row)=>g.ready?g.p95:-1, (g:Row)=>g.ready?latency(g.p95):'—'],
  ],
} as const;

export function PlayInsights({ visits, games, days }:Pick<Dashboard,'visits'|'games'|'days'>) {
  const [tab,setTab] = useState<'play'|'load'>('play');
  const [sort,setSort] = useState({index:0,asc:false});
  const fields = columns[tab];
  const bySlug = new Map(games.map(g=>[g.slug,g]));
  const value = fields[sort.index][1];
  const ordered = [...visits.games].sort((a,b)=>{
    const x = value(a), y = value(b);
    if (x < 0 || y < 0) return y-x;
    return (x-y)*(sort.asc?1:-1) || b.opens-a.opens;
  });
  const sum = (key:Exclude<keyof Row,'slug'>) => ordered.reduce((total,g)=>total+g[key],0);
  const failed = sum('failed'), ready = sum('ready'), exits = sum('exits'), quick = sum('quick');
  const metrics = [
    [Timer,'前台游玩',duration(sum('duration')),sum('played')+' 次进入游玩'],
    [DoorOpen,'快速退出率',pct(quick,exits),quick+' / '+exits+' 次已结束访问'],
    [Flag,'对局完成率',pct(sum('finishes'),sum('starts')),sum('finishes')+' / '+sum('starts')+' 局'],
    [Gauge,'加载失败率',pct(failed,failed+ready),failed+' 次失败 · '+ready+' 次成功'],
  ] as const;
  return <section className="glass insights" aria-labelledby="insight-title">
    <header><h2 id="insight-title"><Activity size={20} aria-hidden />游玩体验</h2>
      <a className="text-link" href="/admin/ratings">游戏质量与评价 ↗</a>
      <div role="group" aria-label="体验指标">{(['play','load'] as const).map(v=>
        <button type="button" key={v} aria-pressed={v===tab} onClick={()=>{setTab(v);setSort({index:0,asc:false});}}>
          {v==='play'?'游玩表现':'加载质量'}
        </button>)}</div>
    </header>
    <div className="insight-summary">{metrics.map(([Icon,label,number,caption])=>
      <div key={label}><span><Icon size={16} aria-hidden />{label}</span><b>{number}</b><small>{caption}</small></div>
    )}</div>
    <div className="audience">
      <span>新注册 <b>{visits.registered}</b> 人，其中 <b>{visits.newRanked}</b> 人上榜</span>
      <span>参与榜单 <b>{visits.competitors} / {visits.active}</b> 个活跃账号</span>
      <span>完成每日挑战 <b>{visits.challengers}</b> 人</span>
      {days>1 && <span>跨日回访 <b>{visits.returning}</b> 人 · {pct(visits.returning,visits.active)}</span>}
      {days>1 && <span>每日挑战次日回访 <b>{visits.challengeReturn} / {visits.challengeSample}</b> 人</span>}
      {days>1 && <span>「初次留名」次日回访 <b>{visits.badgeReturn} / {visits.badgeSample}</b> 人</span>}
    </div>
    {ordered.length ? <div className="insight-scroll" tabIndex={0} role="region" aria-label="分游戏体验数据，可横向滚动">
      <table aria-label={tab==='play'?'分游戏游玩表现':'分游戏加载质量'}>
        <thead><tr><th scope="col">游戏</th>{fields.map(([label],i)=>
          <th key={label} scope="col" aria-sort={sort.index===i?(sort.asc?'ascending':'descending'):undefined}>
            <button type="button" onClick={()=>setSort({index:i,asc:i===sort.index && !sort.asc})}>{label}
              {sort.index===i && (sort.asc?<ArrowUp size={13}/>:<ArrowDown size={13}/>)}
            </button>
          </th>)}</tr></thead>
        <tbody>{ordered.map(g=>{
          const game=bySlug.get(g.slug);
          const url=gameArtwork(g.slug,game?.coverUrl);
          return <tr key={g.slug}><th scope="row"><span>{url && <i style={{backgroundImage:`url(${url})`}} />}
            {game?.title ?? g.slug}{game?.hidden ? ' · 已下架':''}</span></th>
            {fields.map(([label,,format],i)=><td data-sort={i===sort.index} key={label}>{format(g)}</td>)}</tr>;
        })}</tbody>
      </table>
    </div> : <p className="insight-empty">还没有播放器上报的记录。新数据会在玩家打开游戏后陆续出现。</p>}
    <p>{tab==='play' ? `就绪后前台停留不足 ${visits.quickSeconds} 秒且未完成一局计为快退。时长只累计游玩期间的前台时间。`
      : '加载耗时从点击打开到游戏就绪。P95 表示 95% 的成功加载用时不超过该值。'}</p>
    <details><summary>统计口径</summary>
      <p>一次打开对应一次加载，重试和播放器重开会重新计数。仅展示本期打开过的游戏。访问按打开日归属，离开或超过 90 秒无更新按结束处理。未开局只统计已结束且未发出开局信号的协议游戏。快退率分母为已就绪且已结束的访问。</p>
      <p>平均时长按进入游玩的访问计算，一次可包含多局。无协议的普通 HTML 按加载完成后的前台时间估算，不参与对局完成率。完成指收到结算信号，无需登录或提交。失败率不含还在加载和加载中退出。网络中断时可能漏报。</p>
      <p>开局后快退是快速退出中已收到开局信号的部分。中途退出指离开时有未完成对局，不限时长。两项可能重叠。</p>
      <p>跨日回访指统计期内至少两个北京时间自然日有开局或有效上榜记录的同一账号。新注册、榜单及挑战以服务器记录为准。系统不关联游客跨次访问。</p>
      {days>1 && <p>次日回访分别以本期第一次完成每日挑战和账号首次上榜为起点。只统计次日已过完的账号，看次日是否再次开局或上榜。两组可能重叠，不能据此推断回访原因。</p>}
    </details>
  </section>;
}
