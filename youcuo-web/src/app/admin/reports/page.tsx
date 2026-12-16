import { redirect } from 'next/navigation';
import { Inbox, ShieldCheck, Trophy } from 'lucide-react';
import { reportDirectory,targets } from '@arcade-server/reports';
import { decisionLabel } from '@arcade-server/conduct';
import { adminSession } from '@/lib/backend';
import { firstQuery } from '@/lib/game';
import { localTime } from '@/lib/feedback';
import { ToolsHeader,Result,type Query } from '../tools';
import { ControlNav,Pages,PlayerSummary,choicesFor,option,playerLink } from '../moderation';
import { DecisionForm } from '../decision';

export const metadata={title:'举报中心'};

export default async function Page({searchParams}:{searchParams:Promise<Query>}) {
  if (!(await adminSession()).signedIn) redirect('/admin/login?next=reports');
  const query=await searchParams;
  const q=firstQuery(query.q).trim(),kind=firstQuery(query.kind),status=firstQuery(query.status)||'open';
  const data=reportDirectory(status,kind,q,Number(firstQuery(query.page)));
  const filters=new URLSearchParams({q,kind,status,page:String(data.page)});
  return <>
    <ToolsHeader title="举报中心" description="核对举报时的公开内容，再决定处理方式。举报说明与内部备注仅管理员可见。"/>
    <ControlNav current="reports"/>
    <Result query={query}/>
    <div className="tools-stack">
      <div className="report-stats">
        <a className="glass" href="/admin/reports"><Inbox/>待处理<strong>{data.pending}</strong></a>
        <a className="glass" href="?kind=score"><Trophy/>待核实成绩<strong>{data.scores}</strong></a>
        <a className="glass" href="?status=closed"><ShieldCheck/>已处理<strong>{data.closed}</strong></a>
      </div>
      <section className="glass admin-panel">
        <form className="admin-form control-filter" method="get">
          <label>处理状态<select name="status" defaultValue={status}>
            <option value="open">待处理</option><option value="closed">已处理</option><option value="all">全部状态</option>
          </select></label>
          <label>举报对象<select name="kind" defaultValue={kind}>
            <option value="">全部类型</option>
            {Object.entries(targets).map(([value,text])=><option key={value} value={value}>{text}</option>)}
          </select></label>
          <label>昵称或举报编号<input type="search" name="q" maxLength={40} defaultValue={q} placeholder="玩家、举报人或编号"/></label>
          <button className="button primary">筛选</button><a className="text-link" href="/admin/reports">重置</a>
        </form>
      </section>
      {!data.total && <div className="glass case-empty"><ShieldCheck size={30}/><p>{status==='open'&&!kind&&!q?'暂时没有待处理的举报。':'暂无符合条件的举报。'}</p></div>}
      {data.items.map(item=>{
        const options=item.active?choicesFor(item.state,item.kind==='profile'?'profile':'other'):[];
        if (item.active && item.kind==='score') options.unshift(option('withdraw','撤销被举报的这局成绩，重新计算个人最佳和榜单名次。'));
        if (item.active && item.kind==='review') options.unshift(option('hide','隐藏该评价，公开评分和推荐将同步更新。'));
        options.push(option('handled','已通过其他入口处理，或原内容已撤下。'),option('dismiss','不对玩家或内容采取措施。'));
        return <article className="glass admin-panel report-card" key={item.id}>
          <div className="case-head">
            <h2><span>#{item.id}</span>{targets[item.kind]}</h2>
            <small>{item.outcome?'已处理':'待处理'} · {localTime(item.created_at)}</small>
          </div>
          <div className="report-evidence">
            <div><small>举报人 · {item.author}</small><p className="message-copy">{item.reason}</p></div>
            <div><small>举报时的内容 · {item.name}</small><p className="message-copy">{item.snapshot}</p></div>
          </div>
          {!item.outcome && <PlayerSummary state={item.state} showCard={item.kind==='profile'&&item.active}/>}
          <div className="admin-actions">
            <a className="text-link" href={playerLink(item.target,item.name)}>玩家管理 ↗</a>
            <a className="text-link" href={'/admin/leaderboards?period=history&player='+item.target}>历史成绩 ↗</a>
            {item.slug && <a className="text-link" href={'/games/'+item.slug}>查看游戏 ↗</a>}
          </div>
          {item.outcome?<div className="report-outcome"><strong>{decisionLabel(item.outcome)}</strong> · {localTime(item.resolved_at!)}
            <p>内部说明 · {item.note}</p></div>:<>
            {!item.active && <p className="form-error">原内容已改变或已处理。请核对后结案，新内容需单独处理。</p>}
            <DecisionForm report id={item.id} to={'/admin/manage/reports?'+filters} choices={options}/>
          </>}
        </article>;
      })}
      <Pages data={data} params={filters}/>
    </div>
  </>;
}
