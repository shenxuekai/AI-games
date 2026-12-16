import { Discover } from '@/components/games/discovery';
import { loadCatalog } from '@/lib/backend';

export const metadata = { title: '热门排行榜' };

export default async function Popular() {
  const games = await loadCatalog();
  return <div className="wrap inner-page popular-page">
    <header className="page-heading">
      <h1>热门排行榜</h1>
      <p>按北京时间今天及前 6 天的公开游玩次数排名。游客和登录玩家都计入，次数相同并列。</p>
    </header>
    <Discover mode="popular" games={games.map(({ slug, title, category, coverUrl }) => ({ slug, title, category, coverUrl }))} />
  </div>;
}
