'use client';

import { useState, useEffect, useRef, type FormEvent } from 'react';
import { ArrowUpRight, KeyRound, ShieldCheck, MonitorSmartphone, UserRound, Copy,MailCheck } from 'lucide-react';
import { EmailCode,emailFields } from '@/components/ui/email-code';
import type { accountSettings } from '@arcade-server/account';
import { PlayerAuth } from '@/components/ui/player-auth';
import { PlayerAvatar } from '@/components/ui/player-avatar';
import { useFavorites } from '@/components/ui/favorites';
import { localTime } from '@/lib/feedback';
import { playRequest,RankingRequestError } from '@/lib/ranking-client';
import { Share } from '@/components/ui/share';

type Data=ReturnType<typeof accountSettings>;

function EmailPanel({data,reload}:{data:Data;reload:()=>Promise<void>}) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function bind(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form=new FormData(e.currentTarget);
    if (!form.get('email_challenge_id')) {setError('请先发送邮箱验证码。');return;}
    setBusy(true);setError('');
    try {
      await playRequest('account',{action:'bind',nickname:data.nickname,current:form.get('current'),...emailFields(form)});
      await reload();
    } catch(e) {setError(e instanceof Error?e.message:'绑定失败，请稍后重试。');}
    finally {setBusy(false);}
  }
  if (!data.mail.enabled && !data.email) return null;
  return <section className="glass admin-panel email-panel">
    <h2><MailCheck size={20}/>找回邮箱</h2>
    {data.email?<><strong>{data.email}</strong>
      <small role="status">已验证 · {localTime(data.verifiedAt)} · 仅自己可见</small></>:
      <form className="admin-form" onSubmit={bind}>
        <p>绑定后可用邮箱验证码重设口令。邮箱不会展示在公开主页或榜单中。</p>
        <EmailCode purpose="binding" busy={busy}/>
        <label>当前登录口令<input required name="current" type="password" autoComplete="current-password" minLength={12} maxLength={128}/></label>
        {error && <p role="alert" className="form-error">{error}</p>}
        <button disabled={busy} className="button primary">{busy?'正在绑定…':'验证并绑定邮箱'}</button>
      </form>}
  </section>;
}
type Result={removed?:number;code?:string;signedOut?:boolean};

function Editor({data,update,expired}:{data:Data;update:(card:Data['card'])=>void;expired:()=>void}) {
  const {nickname,card}=data;
  const [preview,setPreview]=useState('');
  const [remove,setRemove]=useState(false);
  const [error,setError]=useState('');
  const [saving,setSaving]=useState(false);
  useEffect(()=>()=>{if (preview) URL.revokeObjectURL(preview);},[preview]);
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();setSaving(true);setError('');
    const form=new FormData(event.currentTarget);
    form.set('nickname',nickname);form.set('revision',card.revision);
    try {
      const response=await fetch('/api/play/card',{method:'POST',body:form});
      const value=await response.json();
      if (response.status===401) return expired();
      if(!response.ok) throw new Error(value.error);
      update(value);
    } catch(e){setError(e instanceof Error?e.message:'资料保存失败。');}
    finally {setSaving(false);}
  }
  return <form className="admin-form identity-editor" onSubmit={save}>
    <div className="avatar-chooser">
      <PlayerAvatar nickname={nickname} avatar={remove?null:preview||card.avatar}/>
      <div><strong>{nickname}</strong>
        <label>自定义头像<input type="file" name="avatar" accept="image/jpeg,image/png,image/webp" disabled={remove}
          onChange={e=>{const f=e.currentTarget.files?.[0];setError('');
            if (f && f.size>2097152) {e.currentTarget.value='';setPreview('');setError('头像不能超过 2 MB。');return;}
            setPreview(f?URL.createObjectURL(f):'');}}/></label>
        <small>2 MB 以内的静态 PNG、JPEG 或 WebP，居中裁成正方形。</small>
        {card.avatar && <label className="switch-line"><input type="checkbox" name="remove" checked={remove} onChange={e=>setRemove(e.target.checked)}/>移除头像</label>}
      </div>
    </div>
    <label>个人简介<textarea name="bio" defaultValue={card.bio} maxLength={140} rows={3} placeholder="喜欢哪类游戏？最擅长什么玩法？"/></label>
    <div className="permission-note">
      <label className="switch-line"><input name="visible" type="checkbox" value="yes" defaultChecked={!!card.publicId}/>公开我的玩家主页</label>
      <small>开启后，其他人可以通过榜单昵称或分享链接看到你的头像、昵称、简介、已解锁成就和上架游戏的当前最佳成绩。关闭后旧链接失效，公开榜单和短评仍显示昵称。</small>
    </div>
    {error && <p role="alert" className="form-error">{error}</p>}
    <div className="studio-actions">
      <button className="button primary" disabled={saving}>保存资料</button>
      {card.publicId && <><a href={'/players/'+card.publicId} className="text-link">查看主页<ArrowUpRight size={15}/></a>
        <Share label="分享主页" path={'/players/'+card.publicId} text={nickname+' 的游作集主页'}/></>}
    </div>
  </form>;
}

function Settings({name}:{name:string}) {
  const {refresh}=useFavorites();
  const [data,setData]=useState<Data>();
  const [error,setError]=useState('');
  const [saved,setSaved]=useState('');
  const [code,setCode]=useState('');
  const [copied,setCopied]=useState('');
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [deviceNotice,setDeviceNotice]=useState('');
  const [target,setTarget]=useState('');
  const codeBox=useRef<HTMLInputElement>(null);
  const seq=useRef(0);

  function expired(){setData(undefined);setCode('');refresh();}
  async function read() {
    const job=++seq.current;
    setError('');
    try {
      const next=await playRequest<Data>('account');
      if(job!==seq.current) return;
      if(next.nickname!==name) {expired();return;}
      setData(next);
    }catch(e) {
      if (job!==seq.current) return;
      if(e instanceof RankingRequestError && e.status===401) expired();
      else setError('账号信息加载失败。');
    }
  }
  useEffect(()=>{void read();return ()=>{seq.current++;};},[name]);

  async function action(kind:string,body:Record<string,unknown>={}) {
    setBusy(true);
    try {
      return await playRequest<Result>('account',{action:kind,nickname:name,...body});
    } catch(e) {
      if(e instanceof RankingRequestError && (e.status===401 || e.status===409)) expired();
      throw e;
    } finally {setBusy(false);}
  }
  async function credentials(e:FormEvent<HTMLFormElement>,kind:'code'|'password') {
    e.preventDefault();
    const form=e.currentTarget;
    const values=new FormData(form);
    setTarget(kind);setNotice('');
    if(kind==='password' && values.get('password')!==values.get('confirm')) {setNotice('两次新口令不一致。');return;}
    try {
      const result=await action(kind,{current:values.get('current'),password:values.get('password')});
      form.reset();
      if(result.signedOut) {location.replace('/me?changed=1');return;}
      if(result.code) {setCode(result.code);setCopied('');await read();}
    } catch(e){setNotice(e instanceof Error?e.message:'操作失败，请重试。');}
  }
  async function revoke(id?:string){
    setDeviceNotice('');
    try {
      const result=await action(id?'revoke':'others',{id});
      setDeviceNotice('已退出 '+result.removed+' 个登录会话。');
      await read();
    }catch(e){setDeviceNotice(e instanceof Error?e.message:'退出失败，请重试。');}
  }
  async function copyCode(){
    try {await navigator.clipboard.writeText(code);setCopied('已复制');}
    catch {codeBox.current?.focus();codeBox.current?.select();setCopied('已选中，请手动复制');}
  }

  if(error) return <p role="alert">{error}<button type="button" className="text-link" onClick={()=>read()}>重新加载</button></p>;
  if(!data) return <p role="status">正在读取账号…</p>;
  return <div className="settings-grid">
    <section className="glass admin-panel identity">
      <h2><UserRound size={20}/>个人资料</h2>
      <Editor key={data.card.revision} data={data} expired={expired} update={card=>{seq.current++;setData(current=>current?{...current,card}:current);setSaved('个人资料已保存。');}}/>
      {saved && <p role="status" className="save-status">{saved}</p>}
    </section>
    <div className="account-access">
      <EmailPanel data={data} reload={read}/>
      <section className="glass admin-panel code-panel">
        <h2><ShieldCheck size={20}/>备用恢复码</h2>
        <p>忘记口令时，使用昵称和一次性恢复码重设口令。请提前生成并保存在本机以外的安全位置。</p>
        {code?<div className="code-reveal">
          <strong>恢复码仅显示这一次</strong>
          <input ref={codeBox} readOnly value={code} aria-label="一次性恢复码" onFocus={e=>e.target.select()}/>
          <div className="studio-actions">
            <button className="text-link" onClick={copyCode}><Copy size={15}/>{copied || '复制恢复码'}</button>
            <button className="button secondary compact" onClick={()=>setCode('')}>我已保存</button>
          </div>
        </div>:<form className="admin-form" onSubmit={e=>credentials(e,'code')}>
          <small>{data.codeIssued?'上次生成于 '+localTime(data.codeIssued)+'，重新生成会使旧码立即失效。':'尚未生成。建议另存一份，以便无法使用邮箱时找回。'}</small>
          <label>验证当前口令<input type="password" name="current" required autoComplete="current-password" minLength={12} maxLength={128}/></label>
          {target==='code' && notice && <p className="form-error" role="alert">{notice}</p>}
          <button className="button secondary" disabled={busy}>{data.codeIssued?'重新生成恢复码':'生成恢复码'}</button>
        </form>}
      </section>
      <section className="glass admin-panel password-panel">
        <details><summary><KeyRound size={19}/>修改口令</summary>
          <form className="admin-form" onSubmit={e=>credentials(e,'password')}>
            <label>当前口令<input type="password" name="current" required autoComplete="current-password" minLength={12} maxLength={128}/></label>
            <label>新口令<input type="password" name="password" required minLength={12} maxLength={128} autoComplete="new-password"/></label>
            <label>确认新口令<input type="password" name="confirm" required minLength={12} maxLength={128} autoComplete="new-password"/></label>
            <small>至少 12 个字符。修改后所有设备都会退出，原恢复码失效，请重新登录并生成新码。</small>
            {target==='password' && notice && <p className="form-error" role="alert">{notice}</p>}
            <button className="button primary" disabled={busy}>修改并退出登录</button>
          </form>
        </details>
      </section>
    </div>
    <section className="glass admin-panel device-panel">
      <h2><MonitorSmartphone size={20}/>登录设备 <small>{data.devices.length} 个会话</small></h2>
      <p>按浏览器会话列出，设备名称根据浏览器信息估计。时间按北京时间显示。</p>
      {data.devices.map(d=><div className="device-row" key={d.id}>
        <div><strong>{d.label}</strong><small>登录于 {localTime(d.issued)} · 最近使用 {d.seen?localTime(d.seen):'未知'}</small></div>
        {d.current?<span className="this-device">当前设备</span>:<button className="text-link" disabled={busy} onClick={()=>revoke(d.id)}>退出该设备</button>}
      </div>)}
      <div className="studio-actions">
        <button className="button secondary compact" disabled={busy || data.devices.length<=1} onClick={()=>revoke()}>退出其他设备</button>
        <button className="text-link" disabled={busy} onClick={()=>read()}>刷新列表</button>
        <span role="status">{deviceNotice}</span>
      </div>
    </section>
  </div>;
}

export function SettingsPanel() {
  const {player,ready}=useFavorites();
  if(!ready) return <p>正在读取登录状态…</p>;
  return player?<Settings key={player.nickname} name={player.nickname}/>:<section className="glass admin-panel player-auth inbox-auth"><PlayerAuth /></section>;
}
