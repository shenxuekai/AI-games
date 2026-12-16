'use client';

import { Check, Copy } from 'lucide-react';
import { useRef, useState } from 'react';

export function Prompt({ text }: { text: string }) {
  const box = useRef<HTMLTextAreaElement>(null);
  const [notice, setNotice] = useState('');

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setNotice('已复制');
    } catch {
      box.current?.focus();
      box.current?.select();
      setNotice('已选中，请手动复制');
    }
  }

  return <section className="glass admin-panel">
    <div className="feedback-title">
      <h2>给 AI 的提示词</h2>
      <button type="button" className="text-link" onClick={copy} aria-live="polite">
        {notice === '已复制' ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
        {notice || '复制提示词'}
      </button>
    </div>
    <p>附上下载的模板和你的玩法要求，交给 AI 改编。</p>
    <textarea ref={box} aria-label="接入提示词" rows={6} readOnly defaultValue={text} />
  </section>;
}
