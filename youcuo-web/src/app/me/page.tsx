import { loadCatalog } from '@/lib/backend';
import { Profile } from './profile';

export const metadata = { title: '个人中心', robots: { index: false, follow: false } };

export default async function MyPage() {
  const games = await loadCatalog();
  return <section className="wrap inner-page my-page">
    <Profile catalog={games.map(({ slug, coverUrl, title, category }) => ({ slug, coverUrl, title, category }))} />
  </section>;
}
