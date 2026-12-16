import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ChartNoAxesCombined, LibraryBig, MessagesSquare, Braces, Star, UsersRound, Megaphone, ShieldCheck, Trophy, Layers3 } from 'lucide-react';
import { TransitionLink } from '@/animations/route-motion';
import { adminCatalog } from '@/lib/backend';
import { UploadWizard } from './upload-wizard';
import { firstQuery } from '@/lib/game';

export const metadata: Metadata = { title: '管理后台' };
const versionLabels = { draft: '草稿', published: '已发布', historical: '历史版本' } as const;

export default async function AdminPage({ searchParams }: {
  searchParams: Promise<{ sample?: string; error?: string }>;
}) {
  const query = await searchParams;
  const data = await adminCatalog(firstQuery(query.sample));
  if (!data) redirect('/admin/login');
  const { fields, categories, inputModes, versions, samples } = data;
  const error = firstQuery(query.error);
  return (
    <>
      <header className="section-heading admin-title">
        <div><h1>管理后台</h1><p>上传游戏包，试玩后发布。</p></div>
        <form method="post" action="/admin/actions/logout" className="admin-actions">
          <TransitionLink className="button secondary" href="/admin/library" prefetch={false}>
            <LibraryBig size={18} aria-hidden />游戏运营
          </TransitionLink>
          <TransitionLink className="button secondary" href="/admin/collections" prefetch={false}>
            <Layers3 size={18} aria-hidden />专题与周赛
          </TransitionLink>
          <TransitionLink className="button secondary" href="/admin/players" prefetch={false}>
            <UsersRound size={18} aria-hidden />玩家管理
          </TransitionLink>
          <TransitionLink className="button secondary" href="/admin/leaderboards" prefetch={false}>
            <Trophy size={18} aria-hidden />排行榜管理
          </TransitionLink>
          <TransitionLink className="button secondary" href="/admin/reports" prefetch={false}>
            <ShieldCheck size={18} aria-hidden />举报中心
          </TransitionLink>
          <TransitionLink className="button secondary" href="/admin/site" prefetch={false}>
            <Megaphone size={18} aria-hidden />站点与公告
          </TransitionLink>
          <TransitionLink className="button secondary" href="/admin/feedback" prefetch={false}>
            <MessagesSquare size={18} aria-hidden />玩家反馈
          </TransitionLink>
          <TransitionLink className="button secondary" href="/admin/ratings" prefetch={false}>
            <Star size={18} aria-hidden />游戏质量与评价
          </TransitionLink>
          <TransitionLink className="button secondary" href="/admin/integration" prefetch={false}>
            <Braces size={18} aria-hidden />AI 游戏接入
          </TransitionLink>
          <TransitionLink className="button primary" href="/admin/dashboard" prefetch={false}>
            <ChartNoAxesCombined size={18} aria-hidden />数据看板
          </TransitionLink>
          <button className="button secondary">退出</button>
        </form>
      </header>
      <div className="admin-columns">
        <section className="glass admin-panel">
          <h2>上传游戏</h2>
          <div className="admin-samples">
            {samples.filter(s => !s.series).map(({ id, title }) => (
              <TransitionLink key={id} href={`/admin?sample=${id}`} className="text-link">填入《{title}》资料</TransitionLink>
            ))}
          </div>
          <details className="collection-samples" open={samples.some(s => s.series && s.id === query.sample)}>
            <summary>更多作品资料 · 轻游系列</summary>
            <div className="admin-samples">{samples.filter(s => s.series).map(({ id, title }) => (
              <TransitionLink key={id} href={`/admin?sample=${id}`} className="text-link">填入《{title}》资料</TransitionLink>
            ))}</div>
          </details>
          {error && <p className="form-error" role="alert">{error}</p>}
          <UploadWizard key={query.sample ?? 'blank'} initial={data.mode} fields={fields} categories={categories} inputModes={inputModes} />
        </section>
        <aside className="glass admin-panel">
          <h2>游戏版本</h2>
          {versions.length ? <ul className="version-list">
            {versions.map((version) => (
              <li key={version.id}>
                <TransitionLink href={`/admin/games/${version.id}`}><strong>{version.title}</strong><small>{version.filename}</small></TransitionLink>
                <span>{version.hidden && version.status === 'published' ? '已下架' : versionLabels[version.status]}</span>
              </li>
            ))}
          </ul> : <p>上传后的游戏草稿会显示在这里。</p>}
        </aside>
      </div>
    </>
  );
}
