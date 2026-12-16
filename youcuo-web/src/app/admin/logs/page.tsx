import { redirect } from 'next/navigation';
import { ScrollText } from 'lucide-react';
import { auditDirectory } from '@arcade-server/reports';
import { labels } from '@arcade-server/conduct';
import { adminSession } from '@/lib/backend';
import { firstQuery } from '@/lib/game';
import { localTime } from '@/lib/feedback';
import { ToolsHeader,type Query } from '../tools';
import { ControlNav,Pages,playerLink } from '../moderation';

export const metadata={title:'操作日志'};

export default async function Page({searchParams}:{searchParams:Promise<Query>}) {
  if (!(await adminSession()).signedIn) redirect('/admin/login?next=logs');
  const query=await searchParams;
  const q=firstQuery(query.q).trim(),kind=firstQuery(query.kind);
  const data=auditDirectory(q,kind,Number(firstQuery(query.page)));
  return <>
    <ToolsHeader title="操作日志" description="查看成绩、公开内容、账号限制和举报的处理记录。仅管理员可见。"/>
    <ControlNav current="logs"/>
    <div className="tools-stack">
      <section className="glass admin-panel">
        <form className="admin-form control-filter" method="get">
          <label>操作类型<select name="kind" defaultValue={kind}>
            <option value="">全部操作</option>
            {Object.entries(labels).map(([key,label])=><option value={key} key={key}>{label}</option>)}
          </select></label>
          <label>玩家昵称或举报编号<input type="search" name="q" defaultValue={q} maxLength={40}/></label>
          <button className="button primary">筛选</button><a className="text-link" href="/admin/logs">重置</a>
        </form>
      </section>
      <section className="glass admin-panel">
        <h2><ScrollText size={19}/> 操作记录 <small>共 {data.total} 条</small></h2>
        {!data.total && <p className="case-empty">暂无符合条件的操作记录。</p>}
        {data.items.map(item=><article className="audit-row" key={item.id}>
          <div><strong>{labels[item.action]}</strong><small>管理员 #{item.admin_id} · {localTime(item.created_at)}</small></div>
          <div><a className="score-name" href={playerLink(item.player_id,item.name)}>{item.name}</a> · {item.summary}
            <p>处理说明 · {item.reason}</p>
            {!!item.until_at && <small>设置的到期时间 · {localTime(item.until_at)}</small>}</div>
          {item.report_id && <a className="text-link" href={'/admin/reports?status=closed&q='+item.report_id}>举报 #{item.report_id} ↗</a>}
        </article>)}
        <Pages params={new URLSearchParams({q,kind})} data={data}/>
      </section>
    </div>
  </>;
}
