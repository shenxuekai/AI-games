'use client';

import { useRef, useState } from 'react';
import { Copy, Share2, X } from 'lucide-react';

export function Share({label,path,text,note}:{label:string;path:string;text:string;note?:string}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const field=useRef<HTMLTextAreaElement>(null);
  const [url,setUrl]=useState('');
  const [status,setStatus]=useState('');
  function open() {
    setUrl(new URL(path,location.origin).href);
    setStatus('');
    dialog.current?.showModal();
  }
  async function copy() {
    try {await navigator.clipboard.writeText(text+'\n'+url);setStatus('已复制');}
    catch {field.current?.focus();field.current?.select();setStatus('已选中，请手动复制');}
  }
  async function nativeShare() {
    try {await navigator.share({title:'游作集',text,url});}
    catch(e){if ((e as Error).name!=='AbortError') setStatus('请使用复制按钮。');}
  }
  return <>
    <button type="button" className="text-link share-trigger" onClick={open}><Share2 size={15} aria-hidden/>{label}</button>
    <dialog className="nav-dialog share-dialog" ref={dialog} aria-label={label}>
      <header className="dialog-head"><h2>{label}</h2>
        <button type="button" className="icon-button" aria-label="关闭分享" onClick={()=>dialog.current?.close()}><X size={17}/></button>
      </header>
      {note && <p>{note}</p>}
      <textarea ref={field} readOnly aria-label="分享内容" rows={4} value={text+'\n'+url} onFocus={e=>e.currentTarget.select()}/>
      <div className="studio-actions">
        <button type="button" className="button primary" onClick={copy}><Copy size={15}/>{status || '复制内容'}</button>
        {url && typeof navigator.share==='function' && <button type="button" className="button secondary" onClick={nativeShare}>系统分享</button>}
      </div>
      {url && ['localhost','127.0.0.1','play.localhost'].includes(new URL(url).hostname) && <small>当前是本机预览，链接只能在这台电脑上打开。</small>}
    </dialog>
  </>;
}
