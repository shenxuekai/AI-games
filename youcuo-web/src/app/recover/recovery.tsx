'use client';

import { useState, type FormEvent } from 'react';
import { KeyRound } from 'lucide-react';
import { playRequest } from '@/lib/ranking-client';
import { useFavorites } from '@/components/ui/favorites';
import { EmailCode,emailFields,useMailOptions } from '@/components/ui/email-code';

export function Recovery() {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [done,setDone]=useState(false);
  const [backup,setBackup]=useState(false);
  const {options,notice}=useMailOptions();
  const useEmail=!!options?.enabled&&!backup;
  const {refresh}=useFavorites();
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form=e.currentTarget;
    const values=new FormData(form);
    if(useEmail&&!values.get('email_challenge_id')) {setError('请先发送邮箱验证码。');return;}
    if (values.get('password')!==values.get('confirm')) {setError('两次新口令不一致。');return;}
    setBusy(true);setError('');
    try {
      const proof=useEmail?emailFields(values):{nickname:values.get('nickname'),code:values.get('code')};
      await playRequest('recover',{...proof,password:values.get('password')});
      form.reset();setDone(true);refresh();
    }catch(e){setError(e instanceof Error?e.message:'暂时无法重置，请重试。');}
    finally {setBusy(false);}
  }
  return <section className="glass admin-panel recovery-panel">
    <h1><KeyRound size={24}/>找回口令</h1>
    {done?<><p role="status">口令已重置，所有设备已退出，原恢复码已失效。请用昵称和新口令登录。</p>
      <a className="button primary" href="/account">用新口令登录</a></>:<>
      {!options&&!backup && <>{notice}<button type="button" className="text-link" onClick={()=>setBackup(true)}>使用恢复码找回</button></>}
      {options?.enabled && <div className="leaderboard-periods" role="group" aria-label="找回方式">
        <button type="button" disabled={busy} aria-pressed={useEmail} onClick={()=>{setBackup(false);setError('');}}>邮箱验证码</button>
        <button type="button" disabled={busy} aria-pressed={backup} onClick={()=>{setBackup(true);setError('');}}>一次性恢复码</button>
      </div>}
      {(options||backup) && <form className="admin-form" key={useEmail?'email':'code'} onSubmit={submit}>
        {useEmail?<><p>请使用注册或绑定时的邮箱。未绑定邮箱的老账号可使用已保存的恢复码。</p>
        <EmailCode purpose="recovery" busy={busy}/></>:<>
        <p>使用在账号设置中保存的一次性恢复码。没有保存过恢复码时，无法通过昵称单独找回。</p>
        <label>昵称<input name="nickname" required maxLength={40} autoComplete="username"/></label>
        <label>恢复码<input name="code" required maxLength={100} autoComplete="off" spellCheck={false} /></label>
        </>}
        <label>新口令<input name="password" type="password" minLength={12} maxLength={128} required autoComplete="new-password"/></label>
        <label>确认新口令<input name="confirm" type="password" minLength={12} maxLength={128} required autoComplete="new-password"/></label>
        <small>新口令至少 12 个字符。重置成功后所有设备都会退出。</small>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button primary" disabled={busy}>重置口令</button>
      </form>}</>}
  </section>;
}
