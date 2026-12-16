import { resultText } from '@arcade-ranking';
import { redirect } from 'next/navigation';
import { Trophy, History } from 'lucide-react';
import { scoreDirectory } from '@arcade-server/standings';
import { adminSession } from '@/lib/backend';
import { firstQuery } from '@/lib/game';
import { beijingTime } from '@arcade-server/conduct';
import { ToolsHeader,Result,type Query } from '../tools';
import { ControlNav,Pages,playerLink } from '../moderation';

export const metadata={title:'排行榜管理'};
const periods={overall:'总榜',week:'本周榜',history:'历史成绩',withdrawn:'已撤销'};

export default async function Page({searchParams}:{searchParams:Promise<Query>}) {
  if (!(await adminSession()).signedIn) redirect('/admin/login?next=leaderboards');
  const query=await searchParams;
  const [slug='',ruleset='']=firstQuery(query.board).split('/');
  const period=slug==='all' && firstQuery(query.period)!=='withdrawn'?'history':firstQuery(query.period);
  const player=firstQuery(query.player),q=firstQuery(query.q).trim();
  const data=scoreDirectory({slug,ruleset,player,q,period,page:Number(firstQuery(query.page))});
  const board=data.selected,b=board?board.slug+'/'+board.ruleset:'';
  const filters=new URLSearchParams({board:b,period:data.period,q,player,page:String(data.page)});
  const Icon=data.standings?Trophy:History;
  return <>
    <ToolsHeader title="排行榜管理" description="按游戏和赛制查看完整排名，或逐局核对历史成绩。所有时间均为北京时间。"/>
    <ControlNav current="leaderboards"/>
    <Result query={query}/>
    <div className="tools-stack">
      <section className="glass admin-panel">
        <form className="admin-form control-filter" method="get">
          <label>游戏与赛制<select name="board" defaultValue={b||'all'}>
            <option value="all">全部游戏的历史成绩</option>
            {data.boards.map(item=><option key={item.slug+'/'+item.ruleset} value={item.slug+'/'+item.ruleset}>
              {item.title} · {item.ruleset}{item.current?'':' · 非当前榜单'}
            </option>)}
          </select></label>
          <label>查看范围<select name="period" defaultValue={data.period}>
            {Object.entries(periods).map(([v,text])=><option key={v} value={v}>{text}</option>)}
          </select></label>
          {player && <input type="hidden" name="player" value={player}/>}
          <label>搜索昵称<input type="search" name="q" placeholder="全部玩家" maxLength={40} defaultValue={q}/></label>
          <button className="button primary">筛选</button><a className="text-link" href="/admin/leaderboards">重置</a>
        </form>
        {player && <p>当前玩家 · {data.playerName||'未找到'}　<a className="text-link" href="/admin/leaderboards?period=history">查看全部玩家</a></p>}
        <small>每款游戏单独排名，分数相同并列。撤销后保留提交记录，个人最佳按剩余有效成绩重算。</small>
      </section>
      <section className="glass admin-panel score-directory">
        <div className="case-head">
          <h2><Icon size={20}/> {board?.title||'全部游戏'} · {periods[data.period as keyof typeof periods]} <small>共 {data.total} 条</small></h2>
          {board && <span className="trust-tag">{board.casual?'休闲榜 · 未复算':'认证榜'} · {board.score_order==='desc'?'越大越好':'越小越好'}</span>}
        </div>
        {!data.total && <p className="case-empty">暂无符合条件的成绩。</p>}
        {data.items.map(row=><article className="score-entry" key={row.round_hash}>
          {row.rank!==null?<span className="place" data-top={row.rank<=3}>#{row.rank}</span>:
            <span className="rating-status" data-hidden={!!row.withdrawn}>{row.withdrawn?'已撤销':'有效'}</span>}
          <div><a className="score-name" href={playerLink(row.player_id,row.nickname)}>{row.nickname}</a>
            <small>{row.title} · {row.ruleset}{!board && (row.casual?' · 休闲榜':' · 认证榜')}</small></div>
          <strong className="score-value">{resultText(row,row.score)}</strong>
          <div><small>提交时间 · 局号 {row.round_hash.slice(0,8)}</small>{beijingTime(row.accepted_at)}</div>
          <a className="text-link" href={'?period=history&player='+row.player_id}>历史成绩</a>
          <details>
            <summary>{row.withdrawn?'恢复成绩':'撤销成绩'}</summary>
            <form className="admin-form score-decision" action={'/admin/manage/scores?'+filters} method="post">
              <input type="hidden" name="score" value={row.round_hash}/>
              <input type="hidden" name="revision" value={row.revision}/>
              <input type="hidden" name="action" value={row.withdrawn?'restore':'withdraw'}/>
              <label>内部处理说明<input required maxLength={160} name="reason" placeholder="请填写核实依据，仅管理员可见"/></label>
              <button className="button primary compact">{row.withdrawn?'确认恢复':'确认撤销'}</button>
              <small>本次处理只影响选中的这一局，完成后将通知玩家。</small>
            </form>
          </details>
        </article>)}
        <Pages params={filters} data={data}/>
      </section>
    </div>
  </>;
}
