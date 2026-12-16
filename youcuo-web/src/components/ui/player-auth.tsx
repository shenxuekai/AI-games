'use client';

import { X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { PlayerProfile } from '@arcade-ranking';
import { playRequest } from '@/lib/ranking-client';
import { useFavorites } from './favorites';
import { EmailCode,emailFields,useMailOptions } from './email-code';

export function PlayerAuth({ close, onSuccess, titleId = 'player-auth-title',keepOpen=false }: {
  close?: () => void; onSuccess?: (player: PlayerProfile) => void; titleId?: string;keepOpen?:boolean;
}) {
  const { refresh } = useFavorites();
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const registering=authMode==='register';
  const {options,notice}=useMailOptions(registering);
  const verify=registering && options?.registration_verification_required;

  async function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (registering && !options) return;
    if (verify && !data.get('email_challenge_id')) {setAuthError('请先发送邮箱验证码。');return;}
    setAuthBusy(true);
    setAuthError('');
    try {
      const result = await playRequest<{ player: PlayerProfile }>(authMode, {
        nickname: data.get('nickname'), password: data.get('password'),
        ...(verify?emailFields(data):{}),
      });
      refresh();
      onSuccess?.(result.player);
      if (!keepOpen) close?.();
      form.reset();
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : '暂时无法登录，请重试。');
    } finally {
      setAuthBusy(false);
    }
  }

  return (
    <>
      <header className="dialog-head">
        <h2 id={titleId}>{authMode === 'login' ? '玩家登录' : '注册玩家账号'}</h2>
        {close && <button type="button" className="icon-button" aria-label="关闭" onClick={close}><X size={20} aria-hidden /></button>}
      </header>
      <div className="leaderboard-periods" role="group" aria-label="玩家账号">
        <button type="button" disabled={authBusy} aria-pressed={authMode === 'login'} onClick={() => { setAuthMode('login'); setAuthError(''); }}>登录</button>
        <button type="button" disabled={authBusy} aria-pressed={authMode === 'register'} onClick={() => { setAuthMode('register'); setAuthError(''); }}>注册</button>
      </div>
      <form className="admin-form" onSubmit={authenticate}>
        <label>昵称<input name="nickname" required maxLength={40} autoComplete="username" aria-describedby={authMode === 'register' ? titleId+'-guide' : undefined} /></label>
        {registering && <small id={titleId+'-guide'}>昵称会公开展示。{verify?'邮箱仅用于验证和找回口令。':''}</small>}
        {registering && !options && notice}
        {verify && <EmailCode purpose="registration" busy={authBusy}/>}
        <label>口令<input name="password" type="password" required minLength={12} maxLength={128} autoComplete={authMode === 'login' ? 'current-password' : 'new-password'} /></label>
        {authMode === 'register'?<small>至少 12 个字符。{verify?'注册后使用昵称和口令登录。':'注册后可在账号设置生成恢复码。'}</small>:
          <a className="text-link" href="/recover">忘记口令？</a>}
        {authError && <p className="form-error" role="alert">{authError}</p>}
        <button className="button primary" disabled={authBusy||(registering&&!options)}>{authBusy ? '正在处理…' : authMode === 'login' ? '登录' : '注册并登录'}</button>
      </form>
    </>
  );
}
