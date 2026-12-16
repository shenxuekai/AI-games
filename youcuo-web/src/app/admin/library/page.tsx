import { redirect } from 'next/navigation';
import { Search, Sparkles } from 'lucide-react';
import { adminLibrary } from '@/lib/backend';
import { firstQuery, matchesCategory, webCategory } from '@/lib/game';
import { Result, Thumbnail, ToolsHeader, type Query } from '../tools';

export const metadata = { title: '游戏运营' };

export default async function Library({ searchParams }: { searchParams: Promise<Query> }) {
  const data = await adminLibrary();
  if (!data) redirect('/admin/login?next=library');
  const query = await searchParams;
  const q = firstQuery(query.q);
  const state = firstQuery(query.state);
  const category = firstQuery(query.category);
  const sort = firstQuery(query.sort);
  const filters = new URLSearchParams({ q, state, category, sort });
  const online = data.games.filter(g => !g.hidden);
  const games = data.games.filter(g =>
    (!category || matchesCategory(g, category)) &&
    (!state || (state === 'online' && !g.hidden) || (state === 'offline' && g.hidden) || (state === 'featured' && !!g.featured)) &&
    [g.title, g.slug, g.description, g.source?.author].some(s => s?.toLowerCase().includes(q.toLowerCase())));
  if (sort === 'name') games.sort((a, b) => a.title.localeCompare(b.title, 'zh-CN'));
  if (sort === 'oldest') games.reverse();
  if (sort === 'featured') games.sort((a, b) => (a.featured ?? 4) - (b.featured ?? 4));
  return <>
    <ToolsHeader title="游戏运营" description={`已上架 ${online.length} 款 · 已下架 ${data.games.length - online.length} 款。下架会移出推荐，保留游戏版本、成绩和收藏。`} />
    <Result query={query} />
    <div className="tools-stack">
      <section className="glass admin-panel spotlight-panel">
        <h2><Sparkles size={19} aria-hidden />首页推荐</h2>
        <p>按顺序展示选中的游戏。留空时由系统补齐，最多展示 3 款。</p>
        <form className="admin-form tool-filters" action={'/admin/manage/featured?' + filters} method="post">
          {[1, 2, 3].map(n => <label key={n}>推荐位 {n}
            <select name="featured" defaultValue={online.find(g => g.featured === n)?.slug ?? ''}>
              <option value="">自动补齐</option>
              {online.map(g => <option value={g.slug} key={g.slug}>{g.title} · {g.slug}</option>)}
            </select>
          </label>)}
          <button className="button primary">保存推荐</button>
        </form>
      </section>
      <section className="glass admin-panel">
        <h2>游戏列表 <small>{games.length} 款</small></h2>
        <form className="admin-form tool-filters" method="get" action="/admin/library">
          <label>搜索游戏资料<input type="search" name="q" maxLength={60} defaultValue={q} placeholder="名称、标识、简介或作者" /></label>
          <label>上架状态<select name="state" defaultValue={state}>
            <option value="">全部状态</option><option value="online">已上架</option><option value="offline">已下架</option><option value="featured">首页推荐</option>
          </select></label>
          <label>游戏分类<select name="category" defaultValue={category}>
            <option value="">全部分类</option>{data.categories.map(c => <option key={c}>{c}</option>)}
            <option>{webCategory.title}</option>
          </select></label>
          <label>排列顺序<select name="sort" defaultValue={sort}>
            <option value="">最新发布</option><option value="oldest">最早发布</option><option value="name">名称顺序</option><option value="featured">推荐优先</option>
          </select></label>
          <button className="button secondary"><Search size={16} aria-hidden />筛选</button>
          <a className="text-link" href="/admin/library">重置</a>
        </form>
        {!games.length && <p>{data.games.length ? '没有符合条件的游戏。' : '发布游戏后，可以在这里编辑和推荐。'}</p>}
        {games.map(g => <article key={g.slug} className="ops-row" aria-label={g.title}>
          <Thumbnail game={g} />
          <div className="ops-name"><h3>{g.title}</h3><small>{g.category} · {g.slug}{g.source && ` · ${webCategory.title} · ${g.source.author}`}</small></div>
          <span className="state-tag" data-state={g.hidden ? 'hidden' : 'online'}>{g.hidden ? '已下架' : g.featured ? '推荐 ' + g.featured : '已上架'}</span>
          <form method="post" className="admin-actions" action={'/admin/manage/visibility?' + filters}>
            <input type="hidden" name="slug" value={g.slug} />
            <input type="hidden" name="version" value={g.versionId} />
            <a className="text-link" href={`/admin/games/${g.versionId}`}>预览</a>
            <a className="button secondary compact" href={`/admin/library/${g.slug}`}>编辑资料</a>
            <button className="button secondary compact" name="visibility" value={g.hidden ? 'show' : 'hide'}>{g.hidden ? '重新上架' : '下架'}</button>
          </form>
        </article>)}
      </section>
    </div>
  </>;
}
