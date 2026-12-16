import { redirect } from 'next/navigation';
import { MessageSquareText } from 'lucide-react';
import { adminRatings } from '@/lib/backend';
import { localTime } from '@/lib/feedback';
import { firstQuery } from '@/lib/game';
import { Result, ToolsHeader, type Query } from '../tools';
import { QualityTable } from './quality-table';

export const metadata = {title:'游戏质量与评价'};

export default async function RatingsPage({searchParams}:{searchParams:Promise<Query>}) {
  const query = await searchParams;
  const slug = firstQuery(query.slug);
  const status = firstQuery(query.status);
  const data = await adminRatings(slug,status,Number(firstQuery(query.page)));
  if (!data) redirect('/admin/login?next=ratings');
  const {games,reviews} = data;
  const filters = new URLSearchParams({slug,status});
  return <>
    <ToolsHeader title="游戏质量与评价" description="综合近 30 天的游玩体验和当前玩家评价，检查推荐顺序与需要改进的游戏。" />
    <div className="tools-stack">
      <QualityTable games={games} />
      <section id="moderation" className="glass admin-panel">
        <h2><MessageSquareText size={19} aria-hidden />管理评价 <small>共 {reviews.total} 份</small></h2>
        <Result query={query} />
        <p>隐藏后，星级和短评会从公开页面和推荐计算中移除。作者仍能修改或删除，修改后保持隐藏。</p>
        <form method="get" action="/admin/ratings#moderation" className="admin-form tool-filters">
          <label>游戏<select name="slug" defaultValue={slug}>
            <option value="">全部游戏</option>
            {games.map(g=><option key={g.slug} value={g.slug}>{g.title}{g.hidden?' · 已下架':''}</option>)}
          </select></label>
          <label>展示状态<select name="status" defaultValue={status}>
            <option value="">全部状态</option><option value="public">正常</option><option value="hidden">已隐藏</option>
          </select></label>
          <button className="button secondary">筛选</button>
          <a className="text-link" href="/admin/ratings#moderation">重置</a>
        </form>
      </section>
      {!reviews.total && <p className="empty-panel">暂无符合条件的玩家评价。</p>}
      {reviews.items.map(r=><article key={r.id} className="glass admin-panel managed-rating">
        <div className="rating-tools">
          <span className="rating-status" data-hidden={!!r.hidden}>{r.hidden?'已隐藏':'正常'}</span>
          <h3>{r.title}{r.unavailable?' · 已下架':''}</h3>
          <strong>{r.stars} 星</strong>
          <small>{r.nickname} · {localTime(r.at)}</small>
        </div>
        <p className="message-copy">{r.content || '仅评分，未填写短评'}</p>
        <form method="post" action={'/admin/manage/ratings?'+filters+'&page='+reviews.page}>
          <input name="reason" maxLength={160} placeholder="内部处理说明（选填）" aria-label="内部处理说明"/>
          <input type="hidden" name="id" value={r.id} />
          <input type="hidden" name="revision" value={r.revision} />
          <button name="visibility" className="button secondary compact" value={r.hidden?'restore':'hide'}>{r.hidden?'恢复展示':'隐藏评价'}</button>
        </form>
      </article>)}
      {reviews.pages>1 && <nav className="pager" aria-label="评价翻页">
        {reviews.page>1 && <a className="text-link" href={'?'+filters+'&page='+(reviews.page-1)+'#moderation'}>上一页</a>}
        <span>{reviews.page} / {reviews.pages}</span>
        {reviews.page<reviews.pages && <a className="text-link" href={'?'+filters+'&page='+(reviews.page+1)+'#moderation'}>下一页</a>}
      </nav>}
    </div>
  </>;
}
