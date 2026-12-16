'use client';

import { CheckCircle2, MessageSquarePlus, X } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { playRequest } from '@/lib/ranking-client';
import { useFavorites } from '@/components/ui/favorites';
import { feedbackKinds } from '@/lib/feedback';

export function Feedback({ title, version }: { title: string; version: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { player } = useFavorites();
  const [kind, setKind] = useState('bug');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ id: number; tracked: boolean } | null>(null);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = new FormData(event.currentTarget).get('content');
    setError('');
    setBusy(true);
    try {
      setResult(await playRequest('feedback', { kind, content, version }));
    } catch (e) {
      setError(e instanceof Error ? e.message : '提交失败，请稍后重试。');
    } finally { setBusy(false); }
  }
  return <>
    <button className="text-link" type="button" onClick={() => {
      setError('');
      setResult(null);
      dialog.current?.showModal();
    }}><MessageSquarePlus size={16} aria-hidden />报错与建议</button>
    <dialog ref={dialog} className="nav-dialog feedback-dialog" aria-labelledby="feedback-title">
      <header className="dialog-head">
        <h2 id="feedback-title">玩家反馈</h2>
        <button className="icon-button" type="button" aria-label="关闭反馈" onClick={() => dialog.current?.close()}><X size={19} aria-hidden /></button>
      </header>
      {result ? <section className="feedback-result" role="status">
        <CheckCircle2 size={32} aria-hidden />
        <h3>已收到反馈 #{result.id}</h3>
        <p>{result.tracked ? '在个人中心可以查看处理进度和回复。' : '感谢你的反馈，管理员会尽快查看。'}</p>
        <button type="button" className="button secondary" onClick={() => dialog.current?.close()}>返回游戏</button>
      </section> : <form className="admin-form" onSubmit={submit}>
        <strong>{title}</strong>
        <div className="leaderboard-periods" role="group" aria-label="反馈类型">
          {Object.entries(feedbackKinds).map(([key, name]) => <button key={key} type="button" aria-pressed={kind === key}
            onClick={() => setKind(key)} disabled={busy}>{name}</button>)}
        </div>
        <label>反馈内容<textarea name="content" maxLength={1000} rows={5} required
          placeholder={kind === 'bug' ? '操作到哪一步时出现了什么问题？' : '希望游戏有哪些改进？'} /></label>
        <small>{player ? '处理进度会显示在个人中心。' : '将以游客身份提交，无法跟踪进度。'}请勿填写密码或联系方式。</small>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button primary" disabled={busy}>{busy ? '提交中…' : '提交反馈'}</button>
      </form>}
    </dialog>
  </>;
}
