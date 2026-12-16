import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { TransitionLink } from '@/animations/route-motion';
import { Trial } from './trial';
import { GameSource } from '@/components/games/source';
import { adminPreview, adminSession } from '@/lib/backend';

export const metadata: Metadata = { title: '游戏版本预览' };
const statusLabels = { draft: '草稿', published: '已发布', historical: '历史版本' } as const;

export default async function Preview({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = await adminPreview(id);
  if (!result) {
    if (!(await adminSession())?.signedIn) redirect('/admin/login');
    notFound();
  }
  const { game, version } = result;
  return (
    <>
      <TransitionLink className="text-link" href="/admin">返回管理后台</TransitionLink>
      <header className="page-heading"><p>{version.hidden && version.status === 'published' ? '已下架' : statusLabels[version.status]} · {version.filename}</p><h1>{game.title}</h1></header>
      <div className="play-layout">
        <Trial key={game.assetUrl} game={game} report={result.report} />
        <aside className="glass game-rules">
          <h2>05 · 发布版本</h2><p>{game.instructions}</p>
          {game.ranking && <p className="board-trust" data-casual={game.ranking.kind==='casual'}>
            {game.ranking.kind==='casual'?'休闲榜 · 未复算对局':'认证榜 · 服务端复算'}
            {game.ranking.kind && <span>{game.ranking.minimum}–{game.ranking.maximum} {game.scoreUnit} · {game.scoreOrder==='asc'?'越小越好':'越大越好'}</span>}
          </p>}
          <p>{game.ranking ? `榜单已匹配 · ${game.ranking.title}` : '发布后提供本机成绩。'}</p>
          <a className="text-link" href="/admin/integration">查看 AI 游戏接入标准</a>
          {version.hidden && version.status !== 'published' && <p>这款游戏已下架。切换版本后仍需在游戏运营中重新上架。</p>}
          {game.source && <p>收录分类 · {game.category} / 网络收集</p>}
          <GameSource source={game.source} />
          {version.status === 'published' && version.hidden ? (
            <TransitionLink className="button secondary" href="/admin/library">已下架 · 前往游戏运营</TransitionLink>
          ) : version.status === 'published' ? (
            <TransitionLink className="button primary" href={`/games/${game.slug}`}>查看已发布游戏</TransitionLink>
          ) : (
            <form method="post" action={`/admin/actions/publish/${version.id}`}>
              <button className="button primary">{version.status === 'historical' ? '恢复此版本' : '确认发布'}</button>
            </form>
          )}
        </aside>
      </div>
    </>
  );
}
