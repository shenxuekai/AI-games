import { redirect } from 'next/navigation';
import { adminFeedback } from '@/lib/backend';
import { feedbackKinds, feedbackStates, localTime } from '@/lib/feedback';
import { firstQuery } from '@/lib/game';
import { Result, ToolsHeader, type Query } from '../tools';

export const metadata = { title: '玩家反馈' };

export default async function Inbox({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const filter = { status: firstQuery(query.status), kind: firstQuery(query.kind), slug: firstQuery(query.slug) };
  const data = await adminFeedback(filter, Number(firstQuery(query.page)));
  if (!data) redirect('/admin/login?next=feedback');
  const filters = new URLSearchParams(filter);
  return <>
    <ToolsHeader title="玩家反馈" description="按游戏版本排查报错，记录处理进度。登录玩家可以在个人中心查看回复。" />
    <Result query={query} />
    <div className="tools-stack">
      <section className="glass admin-panel">
        <h2>反馈记录 <small>共 {data.total} 条</small></h2>
        <form className="admin-form tool-filters" method="get" action="/admin/feedback">
          <label>游戏<select name="slug" defaultValue={filter.slug}>
            <option value="">全部游戏</option>{data.games.map(g => <option value={g.slug} key={g.slug}>{g.title} · {g.slug}</option>)}
          </select></label>
          <label>反馈类型<select name="kind" defaultValue={filter.kind}>
            <option value="">全部类型</option>{Object.entries(feedbackKinds).map(([v, name]) => <option value={v} key={v}>{name}</option>)}
          </select></label>
          <label>处理状态<select name="status" defaultValue={filter.status}>
            <option value="">全部状态</option>{Object.entries(feedbackStates).map(([v, name]) => <option value={v} key={v}>{name}</option>)}
          </select></label>
          <button className="button secondary">筛选</button>
          <a className="text-link" href="/admin/feedback">重置</a>
        </form>
      </section>
      {!data.items.length && <p className="empty-panel">暂无符合条件的反馈。</p>}
      {data.items.map(f => <article key={f.id} className="glass admin-panel feedback-item">
        <header className="feedback-title">
          <span className="state-tag" data-state={f.status}>{feedbackStates[f.status]}</span>
          <h2>#{f.id} · {feedbackKinds[f.kind]} · {f.title}</h2>
          <a className="text-link" href={`/admin/games/${f.version}`}>试玩反馈版本 ↗</a>
        </header>
        <small>{f.nickname ? '玩家 ' + f.nickname : '游客'} · {localTime(f.created)} · {f.slug} / {f.version.slice(0, 8)}</small>
        <p className="message-copy">{f.content}</p>
        <form className="admin-form tool-filters" method="post" action={`/admin/manage/feedback?${filters}&page=${data.page}`}>
          <input type="hidden" name="id" value={f.id} />
          <input type="hidden" name="updated" value={f.updated} />
          <label>{f.nickname ? '回复玩家' : '处理备注（游客无法查看）'}
            <textarea name="reply" rows={2} maxLength={500} defaultValue={f.reply} placeholder="记录排查结果或下一步安排" />
          </label>
          <label>更新状态<select name="status" defaultValue={f.status}>
            {Object.entries(feedbackStates).map(([v, name]) => <option key={v} value={v}>{name}</option>)}
          </select></label>
          <button className="button primary">保存处理</button>
        </form>
      </article>)}
      {data.pages > 1 && <nav aria-label="反馈翻页" className="pager">
        {data.page > 1 && <a className="text-link" href={`?${filters}&page=${data.page - 1}`}>上一页</a>}
        <span>{data.page} / {data.pages}</span>
        {data.page < data.pages && <a className="text-link" href={`?${filters}&page=${data.page + 1}`}>下一页</a>}
      </nav>}
    </div>
  </>;
}
