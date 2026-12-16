import { ArrowUpRight, Megaphone } from 'lucide-react';
import { loadNews } from '@/lib/backend';

export async function NewsStrip() {
  const {beta,items} = await loadNews('',1,1);
  const post = items[0];
  if (!beta && !post) return null;
  return <a className="news-strip glass" href={post?'/news#post-'+post.id:'/news'}>
    <Megaphone size={18} aria-hidden />
    {beta && <b>开放内测</b>}
    <span>{post ? (post.version?post.version+' · ':'')+post.title : '直接试玩，注册可上榜'}</span>
    <small>公告与更新 <ArrowUpRight size={15} aria-hidden /></small>
  </a>;
}
