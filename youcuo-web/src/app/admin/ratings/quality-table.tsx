'use client';

import { ArrowDown, ArrowUp, ChartNoAxesCombined, Gamepad2, Star, ThumbsUp, SlidersHorizontal } from 'lucide-react';
import { Fragment, useState } from 'react';
import type { qualityReport } from '@arcade-server/game-quality.mjs';

type Game = ReturnType<typeof qualityReport>[number];
const ratio = (a:number,b:number)=>b ? a/b : -1;
const percent = (a:number,b:number)=>b ? +(100*a/b).toFixed(1)+'%' : '—';
const fields = [
  ['质量分', (g:Game)=>g.score ?? -1, (g:Game)=>g.score?.toFixed(1) ?? '—'],
  ['样本', (g:Game)=>g.samples, (g:Game)=>g.samples],
  ['评分', (g:Game)=>g.average ?? -1, (g:Game)=>g.votes ? g.average?.toFixed(1)+' · '+g.votes+'人' : '—'],
  ['点赞', (g:Game)=>g.likes, (g:Game)=>g.likes],
  ['平均游玩', (g:Game)=>ratio(g.duration,g.played), (g:Game)=>g.played ? +(g.duration/g.played/1000).toFixed(1)+' 秒':'—'],
  ['快退率', (g:Game)=>ratio(g.quick,g.exits), (g:Game)=>percent(g.quick,g.exits)],
  ['完成访问占比', (g:Game)=>ratio(g.completed,g.started), (g:Game)=>percent(g.completed,g.started)],
  ['复玩率', (g:Game)=>ratio(g.repeaters,g.accounts), (g:Game)=>percent(g.repeaters,g.accounts)],
  ['加载失败率', (g:Game)=>ratio(g.failed,g.samples), (g:Game)=>percent(g.failed,g.samples)],
] as const;
const parts = [['stars','星级',30],['likes','点赞',8],['kept','留住玩家',20],
  ['time','时长',6],['replay','复玩',6],['completed','完成',15],['loaded','加载',15]] as const;

export function QualityTable({games}:{games:Game[]}) {
  const [sort,setSort] = useState({index:0,asc:false});
  const [active,setActive] = useState('');
  const [reviewOnly,setReviewOnly]=useState(false);
  const value = fields[sort.index][1];
  const flagged = games.filter(g=>!g.hidden && g.warnings.length>0);
  const rows = [...(reviewOnly?flagged:games)].sort((a,b)=>{
    const x = value(a), y = value(b);
    if (x<0 || y<0) return y-x;
    return (x-y)*(sort.asc?1:-1);
  });
  const available = games.filter(g=>!g.hidden);
  const count = available.filter(g=>g.score!==null).length;
  const votes = available.reduce((sum,g)=>sum+g.votes,0);
  const points = available.reduce((sum,g)=>sum+g.points,0);
  const summary = [
    [Gamepad2,'达到评估门槛',count+' / '+available.length,'款已上架游戏'],
    [SlidersHorizontal,'样本不足',available.length-count,'款暂按中性值推荐'],
    [Star,'玩家平均评分',votes?(points/votes).toFixed(1):'—',votes+' 份有效评分'],
    [ThumbsUp,'累计点赞',available.reduce((sum,g)=>sum+g.likes,0),'次有效点赞'],
  ] as const;
  return <section className="glass insights quality-table">
    <header><h2><ChartNoAxesCombined size={21} aria-hidden />质量评估</h2>
      <div className="rating-links"><a className="text-link" href="/admin/dashboard?days=30">游玩明细</a>
        <a className="text-link" href="#moderation">管理评价 ↓</a></div>
    </header>
    <div className="insight-summary">
      {summary.map(([Icon,name,n,caption])=><div key={name}>
        <span><Icon size={16} aria-hidden />{name}</span><b>{n}</b><small>{caption}</small>
      </div>)}
    </div>
    <p>点击游戏名查看得分构成。累计 5 次有效样本后显示质量分。已下架游戏只保留历史数据，不参加推荐。</p>
    <div className="rating-links">
      <button type="button" className={'button compact '+(reviewOnly?'secondary':'primary')} aria-pressed={!reviewOnly} onClick={()=>setReviewOnly(false)}>全部游戏</button>
      <button type="button" className={'button compact '+(reviewOnly?'primary':'secondary')} aria-pressed={reviewOnly} onClick={()=>setReviewOnly(true)}>待复核 · {flagged.length}</button>
      <small>仅提醒，不自动下架</small>
    </div>
    {reviewOnly && !rows.length ? <p>暂无达到复核条件的已上架游戏。</p> : games.length ? <div className="insight-scroll" tabIndex={0} role="region" aria-label="游戏质量明细，可横向滚动">
      <table aria-label="游戏质量评估">
        <thead><tr><th scope="col">游戏</th>{fields.map(([label],i)=>
          <th key={label} scope="col" aria-sort={sort.index===i ? sort.asc?'ascending':'descending' : undefined}>
            <button type="button" onClick={()=>setSort({index:i,asc:i===sort.index && !sort.asc})}>
              {label}{sort.index===i && (sort.asc?<ArrowUp size={14}/>:<ArrowDown size={14}/>)}
            </button></th>)}
          <th scope="col">观察建议</th><th scope="col">评价</th>
        </tr></thead>
        <tbody>{rows.map(g=><Fragment key={g.slug}>
          <tr data-game={g.slug}>
            <th scope="row"><button type="button" aria-expanded={active===g.slug} onClick={()=>setActive(active===g.slug?'':g.slug)}>
              {g.title}{g.hidden?' · 已下架':g.featured?' · 精选 '+g.featured:''}</button></th>
            {fields.map(([label,,format],i)=><td key={label} data-sort={sort.index===i}>{format(g)}</td>)}
            <td><span className="quality-note" data-tone={g.score===null?'new':g.note==='持续观察'?'normal':g.label?'good':'check'}>{g.note}</span></td>
            <td><a className="text-link" href={'/admin/ratings?slug='+g.slug+'#moderation'}>查看</a></td>
          </tr>
          {active===g.slug && <tr><td colSpan={fields.length+3} className="quality-details">
            <div><strong>{g.title}</strong> · 加载失败 {g.failed} 次 · 快退 {g.quick} / {g.exits} 次 · 完成 {g.completed} / {g.started} 次开局访问</div>
            <p>登录玩家复玩 {g.repeaters} / {g.accounts} 人 {g.accounts<5?' · 不足 5 人，复玩项按中性值计分':''}</p>
            {!!g.warnings.length && <p>{g.warnings.join(' · ')}　<a className="text-link" href={'/admin/library?q='+encodeURIComponent(g.slug)}>查看运营与上下架</a></p>}
            {g.score===null ? <p>还需 {5-g.samples} 次有效样本才能评估。</p> :
              <div>{parts.map(([key,name,max])=><b key={key}>{name} {g.parts[key].toFixed(1)} / {max}</b>)}</div>}
          </td></tr>}
        </Fragment>)}</tbody>
      </table>
    </div> : <p>发布游戏后即可在这里查看质量表现。</p>}
    <details><summary>了解计算方式与推荐规则</summary>
      <p>统计近 30 个北京时间自然日内打开、已结束的访问。就绪或加载失败各算一次有效样本。主动在加载中离开的访问不计。评分和点赞采用当前仍有效的全部记录。</p>
      <p>满分 100，星级占 30 分，点赞占 8 分，避免快退占 20 分，前台时长占 6 分，复玩占 6 分，完成占 15 分，加载成功占 15 分。各项用 5 份先验样本平滑，减少个别极端值的影响。</p>
      <p>就绪后前台不足 10 秒且未结算计快退。时长按每次游玩最多 90 秒计算，完成短局至少计一半。完成访问占比看开局访问中至少完成一局的比例，普通 HTML 不计入该项。</p>
      <p>复玩率为近 30 天内玩过同一款游戏至少两局的登录人数，除以该游戏登录玩家数。游客不参与去重。少于 5 人时复玩项取 3 分。</p>
      <p>满 5 份样本后，质量分低于 55、至少 2 次加载失败且占比达到 15%、至少 5 次就绪且快退率达到 40%、至少 5 次开局访问且完成率低于 35%、至少 10 人且复玩率低于 15%、至少 3 人评分且均分低于 3 星，任一情况进入待复核。</p>
      <p>首页自动推荐及游戏库综合推荐按质量分排序，样本不足按 66.25 参与，详情页另考虑分类和操作方式。管理员设置的精选位优先，热门榜仍按开局量排名。</p>
    </details>
  </section>;
}
