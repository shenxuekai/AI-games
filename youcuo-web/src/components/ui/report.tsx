'use client';

import { Flag, ShieldCheck, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { playRequest,RankingRequestError } from '@/lib/ranking-client';
import { useFavorites } from './favorites';
import { PlayerAuth } from './player-auth';

type Subject={name:string} & (
  | {source:'review'; game:string; at:number}
  | {source:'score'; game:string; period:'week'|'overall'; key:string; publicId?:string}
  | {source:'profile'; publicId:string; key:string}
);
const labels={profile:'公开主页',review:'短评',score:'成绩'};

export function ReportButton({subject,compact=false}:{subject:Subject;compact?:boolean}) {
  const {player}=useFavorites();
  const [selected,setSelected]=useState<Subject>();
  if (player?.nickname===subject.name && !selected) return null;
  const label='举报'+subject.name+'的'+labels[subject.source];
  return <>
    <button type="button" className="report-button" aria-label={label} title={label} onClick={()=>setSelected(subject)}>
      <Flag size={14} aria-hidden />{!compact && '举报'}
    </button>
    {selected && createPortal(<ReportDialog subject={selected} close={()=>setSelected(undefined)}/>,document.body)}
  </>;
}

function ReportDialog({subject,close}:{subject:Subject;close:()=>void}) {
  const {player,refresh}=useFavorites();
  const dialog=useRef<HTMLDialogElement>(null);
  const titleId=useId();
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [done,setDone]=useState(0);
  useEffect(()=>{dialog.current?.showModal();},[]);

  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy||!player) return;
    const form=new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      const result=await playRequest<{id:number}>('report',{...subject,nickname:player.nickname,
        kind:form.get('kind'),reason:form.get('reason')});
      setDone(result.id);
    } catch (error) {
      if (error instanceof RankingRequestError && error.status===401) refresh();
      setError(error instanceof Error?error.message:'提交失败，请重试。');
    } finally { setBusy(false); }
  }

  return <dialog className="nav-dialog player-auth report-dialog" ref={dialog} onClose={close} aria-labelledby={titleId}>
    {!player && !done ? <PlayerAuth titleId={titleId} close={close} keepOpen/> :
    <>
      <header className="dialog-head"><h2 id={titleId}>{done?'已收到举报':'举报问题'}</h2>
        <button type="button" className="icon-button" aria-label="关闭" onClick={close}><X size={18}/></button></header>
      {done ? <div className="admin-form" role="status">
        <ShieldCheck size={29}/><p>举报 #{done} 已提交。处理结果会发到你的站内消息。</p>
        <button className="button primary" onClick={close}>知道了</button>
      </div> : player?.nickname===subject.name ? <p>无法举报自己的内容。</p> :
        <form className="admin-form" onSubmit={submit}>
          <p>涉及玩家 · <strong>{subject.name}</strong></p>
          <label>举报对象<select name="kind" defaultValue={subject.source}>
            <option value={subject.source}>{labels[subject.source]}</option>
            <option value="player">该玩家账号</option>
          </select></label>
          <label>问题说明<textarea name="reason" required maxLength={300} rows={4} placeholder="请描述你看到的具体问题，最多 300 字。"/></label>
          <small>仅管理员可见。请勿填写联系方式或口令。</small>
          {error && <p role="alert" className="form-error">{error}</p>}
          <button disabled={busy} className="button primary">{busy?'提交中…':'提交举报'}</button>
        </form>}
    </>}
  </dialog>;
}
