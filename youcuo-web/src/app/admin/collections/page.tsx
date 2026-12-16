import { redirect } from 'next/navigation';
import { CalendarDays,Layers3,Plus } from 'lucide-react';
import { editorialData,palettes } from '@arcade-server/editorial';
import { adminSession } from '@/lib/backend';
import { localTime } from '@/lib/feedback';
import { ToolsHeader,Result,type Query } from '../tools';
import { ShelfEditor } from './editor';

export const metadata={title:'专题与周赛'};
export default async function Page({searchParams}:{searchParams:Promise<Query>}) {
  if (!(await adminSession()).signedIn) redirect('/admin/login?next=collections');
  const data=editorialData();
  const {games,shelves,event,planned}=data;
  const eligible=games.filter(g=>g.eligible);
  const nextValid=eligible.some(g=>g.slug===planned?.slug && g.ruleset===planned.ruleset);
  return <>
    <ToolsHeader title="专题与周赛" description="编排首页栏目与合集，指定下周挑战的游戏。"/>
    <Result query={await searchParams}/>
    <div className="tools-stack">
      <section className="glass admin-panel">
        <div className="case-head"><h2><CalendarDays size={21}/> 每周挑战赛</h2><a className="text-link" href="/weekly">查看周赛 ↗</a></div>
        <p>{event?'本周 · '+event.title+' · '+event.participants+' 人参赛':'等待有认证榜的游戏上架'}。周一 00:00 按北京时间换周，正常提交有效成绩即可参赛。</p>
        <form className="admin-form control-filter" action="/admin/manage/collections" method="post">
          <input name="action" value="schedule" type="hidden"/><input name="start" value={data.next} type="hidden"/>
          <input name="revision" value={planned?.revision??''} type="hidden"/>
          <label>下周项目 · {localTime(data.next)} 开始<select name="slug" defaultValue={nextValid?planned?.slug:''}>
            <option value="">自动轮换</option>
            {eligible.map(g=><option key={g.slug} value={g.slug}>{g.title} · {g.ruleset}</option>)}
          </select></label>
          <button className="button primary">保存赛程</button>
        </form>
        {planned&&!nextValid && <small>原定游戏已下架或更换赛制，将自动轮换。</small>}
        <small>仅可选择认证榜。未指定时，系统会尽量避开上周游戏。</small>
      </section>
      <section className="glass admin-panel editorial-admin">
        <div className="case-head"><h2><Layers3 size={21}/> 专题与合集</h2><a className="text-link" href="/collections">查看专题页 ↗</a></div>
        <p>首页展示前三个有可玩游戏的公开栏目。取消公开后可继续编辑草稿。</p>
        <details className="shelf-manage"><summary><Plus size={17}/>新建专题或合集</summary>
          <ShelfEditor games={games} palettes={palettes} limit={shelves.length+1}/>
        </details>
        {shelves.map(s=>{
          const count=s.members.filter(slug=>games.some(g=>g.slug===slug&&!g.hidden)).length;
          return <details className="shelf-manage" key={s.revision+s.id}>
            <summary><span className="place">{s.position}</span>{s.title}<small>{s.kind==='topic'?'专题':'合集'} · {count} 款 · {!s.visible?'草稿':count?'展示中':'暂无上架游戏'}</small></summary>
            {s.visible && count>0 && <a className="text-link" href={'/collections/'+s.id}>查看详情 ↗</a>}
            <ShelfEditor item={s} games={games} palettes={palettes} limit={shelves.length}/>
          </details>;
        })}
      </section>
    </div>
  </>;
}
