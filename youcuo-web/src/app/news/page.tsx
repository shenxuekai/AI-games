import { Megaphone, ScrollText } from 'lucide-react';
import { loadNews } from '@/lib/backend';
import { localTime } from '@/lib/feedback';
import { firstQuery } from '@/lib/game';

export const metadata={title:'公告与更新'};
export default async function News({searchParams}:{searchParams:Promise<{kind?:string;page?:string}>}) {
  const query=await searchParams;
  const kind=['release','notice'].includes(firstQuery(query.kind))?firstQuery(query.kind):'';
  const data=await loadNews(kind,Number(firstQuery(query.page)));
  return <section className="wrap inner-page social-page">
    <header className="page-heading"><h1>公告与更新</h1>
      <p>{data.beta?'游作集正在开放内测，欢迎直接试玩、注册和反馈。':'了解游作集的新功能和站点动态。'}</p>
    </header>
    <nav className="chips" aria-label="动态分类">
      {[['','全部'],['notice','网站公告'],['release','版本更新']].map(([value,label])=>
        <a key={value} href={value?'/news?kind='+value:'/news'} aria-current={value===kind?'page':undefined}>{label}</a>)}
    </nav>
    <div className="social-feed">
      {!data.total && <p className="empty-panel">还没有发布记录。</p>}
      {data.items.map(item=>{
        const Icon=item.kind==='release'?ScrollText:Megaphone;
        return <article className="glass feed-row" key={item.id} id={'post-'+item.id}>
          <div className="feed-icon"><Icon size={21} aria-hidden /></div>
          <div><small>{item.kind==='release'?'版本更新 · '+item.version:'网站公告'} · {localTime(item.published!)}</small>
            <h2>{item.title}</h2><p className="message-copy">{item.content}</p>
          </div>
        </article>;
      })}
    </div>
    {data.pages>1 && <nav className="pager" aria-label="动态翻页">
      {data.page>1 && <a className="text-link" href={'?kind='+kind+'&page='+(data.page-1)}>上一页</a>}
      <span>{data.page} / {data.pages}</span>
      {data.page<data.pages && <a className="text-link" href={'?kind='+kind+'&page='+(data.page+1)}>下一页</a>}
    </nav>}
  </section>;
}
