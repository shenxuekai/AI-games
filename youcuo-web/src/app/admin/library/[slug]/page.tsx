import { notFound, redirect } from 'next/navigation';
import { adminLibrary } from '@/lib/backend';
import { Result, Thumbnail, ToolsHeader, type Query } from '../../tools';

export const metadata = { title: '编辑游戏资料' };

export default async function Editor({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<Query>;
}) {
  const data = await adminLibrary();
  if (!data) redirect('/admin/login?next=library');
  const { slug } = await params;
  const game = data.games.find(g => g.slug === slug);
  if (!game) notFound();
  return <>
    <ToolsHeader title="编辑游戏资料" description={`${game.title} · ${slug} · ${game.hidden ? '已下架' : '已上架'}`} back="/admin/library" />
    <Result query={await searchParams} />
    <form method="post" action="/admin/manage/edit" encType="multipart/form-data" className="admin-columns">
      <input type="hidden" name="slug" value={slug} /><input type="hidden" name="version" value={game.versionId} />
      <section className="glass admin-panel admin-form upload-form">
        <h2 className="span-columns">当前版本</h2>
        <label className="span-columns">游戏名称<input name="title" defaultValue={game.title} maxLength={48} required /></label>
        <label>分类<select name="category" defaultValue={game.category}>{data.categories.map(c => <option key={c}>{c}</option>)}</select></label>
        <label>操作方式<select name="input_mode" defaultValue={game.inputMode}>{data.inputModes.map(m => <option key={m}>{m}</option>)}</select></label>
        <label className="span-columns">简介<textarea name="description" rows={2} defaultValue={game.description} maxLength={120} required /></label>
        <label className="span-columns">玩法说明<textarea name="instructions" rows={5} defaultValue={game.instructions} maxLength={500} required /></label>
        <small className="span-columns">资料随当前版本保存。改动游戏程序或计分规则时，请上传新版本。</small>
      </section>
      <aside className="glass admin-panel admin-form">
        <h2>游戏封面</h2>
        <Thumbnail game={game} />
        <label>上传新封面<input type="file" name="cover" accept="image/png,image/jpeg,image/webp" /></label>
        <small>同款游戏的所有版本共用封面。建议横图 16∶9，支持 PNG、JPEG 或 WebP，最大 2 MB。</small>
        {game.coverUrl && <label className="restore-cover"><input type="checkbox" name="remove" value="yes" />恢复默认封面</label>}
        <button className="button primary">保存资料</button>
      </aside>
    </form>
  </>;
}
