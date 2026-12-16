import { redirect } from 'next/navigation';
import { Megaphone, Radio, ScrollText } from 'lucide-react';
import { adminSite } from '@/lib/backend';
import { localTime } from '@/lib/feedback';
import { firstQuery } from '@/lib/game';
import { Result, ToolsHeader, type Query } from '../tools';

export const metadata = { title:'站点与公告' };
type Entry = NonNullable<Awaited<ReturnType<typeof adminSite>>>['items'][number];
function Target({item}:{item:Entry}) {
  return <><input type="hidden" name="id" value={item.id} /><input type="hidden" name="revision" value={item.revision} /></>;
}
function Editor({item,page}:{item?:Entry;page:number}) {
  return <form className="admin-form post-editor" method="post" action={'/admin/manage/posts?page='+page}>
    {item && <Target item={item}/>}
    <label>类型<select name="kind" defaultValue={item?.kind ?? 'notice'}>
      <option value="notice">网站公告</option><option value="release">版本更新</option>
    </select></label>
    <label>版本号<input name="version" maxLength={32} placeholder="版本更新时填写，如 v1.2" defaultValue={item?.version} /></label>
    <label>标题<input name="title" maxLength={64} required defaultValue={item?.title} /></label>
    <label className="span-columns">正文<textarea name="content" maxLength={2000} required defaultValue={item?.content} rows={4} /></label>
    <button name="action" value={item?'edit':'create'} className="button primary">{item?'保存修改':'立即发布'}</button>
  </form>;
}

export default async function Site({searchParams}:{searchParams:Promise<Query>}) {
  const query=await searchParams;
  const data=await adminSite(Number(firstQuery(query.page)));
  if (!data) redirect('/admin/login?next=site');
  return <>
    <ToolsHeader title="站点与公告" description="设置首页的内测提示，向玩家发布网站公告和版本更新。" />
    <Result query={query} />
    <div className="tools-stack">
      <section className="glass admin-panel spotlight-panel site-mode">
        <div><h2><Radio size={20} aria-hidden />{data.beta?'内测模式':'公开模式'}</h2>
          <p>两种模式都允许游客试玩和直接注册。内测模式在首页展示内测提示。切换不会更改网络监听设置。</p>
        </div>
        <form method="post" action="/admin/manage/mode">
          <input type="hidden" name="revision" value={data.revision} />
          <button className="button secondary" name="mode" value={data.beta?'public':'beta'}>
            {data.beta?'切换到公开模式':'切换到内测模式'}
          </button>
        </form>
      </section>
      <section className="glass admin-panel">
        <h2><Megaphone size={20} aria-hidden />发布内容</h2>
        <Editor page={1}/>
      </section>
      <section className="glass admin-panel">
        <h2><ScrollText size={20} aria-hidden />发布记录 <small>共 {data.total} 条</small></h2>
        <a className="text-link" href="/news">查看公告与更新 ↗</a>
        {!data.total && <p>尚未发布内容。</p>}
        {data.items.map(item=><article className="post-entry" key={item.revision}>
          <div className="rating-tools"><span className="rating-status" data-hidden={!item.published}>{item.published?'已发布':'已撤回'}</span>
            <strong>{item.title}</strong><small>{item.kind==='release'?'版本 '+item.version:'公告'} · {localTime(item.updated)}</small>
            <form method="post" action={'/admin/manage/posts?page='+data.page}>
              <Target item={item}/>
              <button className="button secondary compact" name="action" value={item.published?'withdraw':'publish'}>
                {item.published?'撤回':'重新发布'}
              </button>
            </form>
          </div>
          <details><summary>查看与编辑</summary><Editor item={item} page={data.page}/></details>
        </article>)}
        {data.pages>1 && <nav className="pager" aria-label="发布记录翻页">
          {data.page>1 && <a className="text-link" href={'?page='+(data.page-1)}>上一页</a>}
          <span>{data.page} / {data.pages}</span>
          {data.page<data.pages && <a className="text-link" href={'?page='+(data.page+1)}>下一页</a>}
        </nav>}
      </section>
    </div>
  </>;
}
