'use client';

import { useEffect,useRef,useState } from 'react';
import { Mail, MailCheck, RotateCw } from 'lucide-react';
import { playRequest,RankingRequestError } from '@/lib/ranking-client';

type Options={enabled:boolean;registration_verification_required:boolean;code_expires_in:number;resend_after:number};
type Ticket={challenge_id:string;expires_in:number;resend_after:number};
type Purpose='registration'|'binding'|'recovery';

export function useMailOptions(active=true) {
  const [options,setOptions]=useState<Options>();
  const [failed,setFailed]=useState(false);
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    if(!active) return;
    let disposed=false;
    setFailed(false);
    playRequest<Options>('email-options').then(result=>{if(!disposed) setOptions(result);})
      .catch(()=>{if(!disposed) setFailed(true);});
    return ()=>{disposed=true;};
  },[active,attempt]);
  return {options,notice:failed?<p role="alert" className="form-error">邮件设置加载失败。
    <button type="button" className="text-link" onClick={()=>setAttempt(n=>n+1)}>重新加载</button></p>:
    <small role="status">正在加载验证方式…</small>};
}

export function emailFields(data:FormData) {
  return {email:data.get('email'),email_challenge_id:data.get('email_challenge_id'),email_code:data.get('email_code')};
}

export function EmailCode({purpose,busy}:{purpose:Purpose;busy:boolean}) {
  const address=useRef<HTMLInputElement>(null);
  const [ticket,setTicket]=useState<Ticket>();
  const [sending,setSending]=useState(false);
  const [error,setError]=useState('');
  const [code,setCode]=useState('');
  const [wait,setWait]=useState(0);
  const [expiry,setExpiry]=useState(0);
  const [now,setNow]=useState(Date.now);
  const pending=useRef(0);
  const seconds=Math.max(0,Math.ceil((wait-now)/1000));
  const expired=!!ticket && expiry<=now;
  const ticking=seconds>0 || (!!ticket && !expired);
  useEffect(()=>{
    if(!ticking) return;
    const timer=setInterval(()=>setNow(Date.now()),500);
    return ()=>clearInterval(timer);
  },[ticking]);

  function resetEmail() {
    pending.current++;
    setTicket(undefined);setWait(0);setCode('');setError('');setSending(false);
  }
  async function send() {
    const input=address.current;
    if(!input?.reportValidity() || sending || seconds>0) return;
    const email=input.value.trim(),request=++pending.current;
    setSending(true);setError('');
    try {
      const next=await playRequest<Ticket>('email-code',{email,purpose});
      if(request!==pending.current || email!==input.value.trim()) return;
      const time=Date.now();
      setTicket(next);setCode('');setNow(time);setWait(time+1000*next.resend_after);setExpiry(time+1000*next.expires_in);
      input.form?.querySelector<HTMLInputElement>('[name=email_code]')?.focus();
    } catch(e) {
      if(request!==pending.current) return;
      if(e instanceof RankingRequestError && e.retryAfter) {
        const time=Date.now();
        setNow(time);setWait(time+1000*e.retryAfter);
      }
      setError(e instanceof Error?e.message:'请求失败，请稍后重试。');
    } finally { if(request===pending.current) setSending(false); }
  }
  const detail=purpose==='recovery'?'若已绑定此邮箱，请查收验证码。':'若此邮箱可用，请查收验证码。';
  return <div className="email-fields">
    <label>邮箱<input name="email" ref={address} type="email" autoComplete="email" inputMode="email"
      placeholder="请输入邮箱地址" required maxLength={254} onChange={resetEmail} readOnly={busy}/></label>
    <input type="hidden" name="email_challenge_id" value={ticket?.challenge_id??''}/>
    <div className="code-inputs">
      <label>邮箱验证码<input name="email_code" type="text" inputMode="numeric" autoComplete="one-time-code"
        placeholder="6 位数字" value={code} maxLength={6} pattern="[0-9]{6}" required readOnly={busy}
        onChange={e=>setCode(e.target.value.replace(/[^0-9]/g,''))}/></label>
      <button type="button" className="button secondary compact" disabled={busy||sending||seconds>0} onClick={send}>
        {sending?<RotateCw size={16}/>:ticket?<MailCheck size={16}/>:<Mail size={16}/>}
        {sending?'申请中…':seconds>0?seconds+' 秒后重发':ticket?'重新发送':'发送验证码'}
      </button>
    </div>
    {error?<p className="form-error" role="alert">{error}</p>:ticket && <small className="email-status" role="status">
      {expired?'验证码已过期，请重新发送。':detail+'有效期 '+ticket.expires_in/60+' 分钟。'}</small>}
  </div>;
}
