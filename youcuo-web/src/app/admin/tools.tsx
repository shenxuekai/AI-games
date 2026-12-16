import { ArrowLeft, Gamepad2 } from 'lucide-react';
import { firstQuery, gameArtwork } from '@/lib/game';

export type Query = Record<string, string | string[] | undefined>;

export function ToolsHeader({ title, description, back = '/admin' }: { title: string; description: string; back?: string }) {
  return <header className="page-heading tools-heading">
    <a className="text-link" href={back}><ArrowLeft size={16} aria-hidden />{back === '/admin' ? '返回管理后台' : '返回游戏运营'}</a>
    <h1>{title}</h1>
    <p>{description}</p>
  </header>;
}

const saved = new Map([
  ['collections','内容编排已保存。'],
  ['reports','举报已处理，结果已发送到站内消息。'],['scores','成绩状态已更新，榜单已重新计算。'],
  ['players','玩家账号状态已更新。'],['mode','站点模式已更新。'],['posts','公告与更新记录已保存。'],
  ['ratings', '评价展示状态已更新。'],
  ['edit', '游戏资料已保存。'], ['featured', '首页推荐已更新。'],
  ['visibility', '上架状态已更新。'], ['feedback', '处理记录已保存。'],
]);

export function Result({ query }: { query: Query }) {
  const error = firstQuery(query.error);
  const message = saved.get(firstQuery(query.saved));
  if (error) return <p className="form-error tool-notice" role="alert">{error}</p>;
  return message ? <p role="status" className="tool-notice">{message}</p> : null;
}

export function Thumbnail({ game }: { game: { slug: string; coverUrl: string | null } }) {
  const art = gameArtwork(game.slug, game.coverUrl);
  return <div className="ops-thumb" aria-hidden style={art ? { backgroundImage: `url(${art})` } : undefined}>
    {!art && <Gamepad2 size={26} />}
  </div>;
}
