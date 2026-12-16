import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LockKeyhole } from 'lucide-react';
import { adminSession } from '@/lib/backend';
import { firstQuery } from '@/lib/game';
import { adminDestination } from '@/lib/admin-destination';

export const metadata: Metadata = { title: '管理员登录' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const [session, query] = await Promise.all([adminSession(), searchParams]);
  const next = adminDestination(query.next);
  if (session?.signedIn) redirect(next ? '/admin/' + next : '/admin');
  const setup = session?.setup;
  const error = firstQuery(query.error);
  return (
    <section className="glass auth">
      <LockKeyhole size={26} aria-hidden />
      <h1>{setup ? '设置管理员口令' : '管理员登录'}</h1>
      {error && <p className="form-error" role="alert">{error}</p>}
      <form method="post" action={'/admin/actions/login' + (next ? '?next=' + next : '')} className="admin-form">
        <label>管理员口令<input type="password" name="password" required minLength={12} maxLength={128} autoComplete={setup ? 'new-password' : 'current-password'} /></label>
        {setup && <label>确认口令<input type="password" name="confirm" required minLength={12} maxLength={128} autoComplete="new-password" /></label>}
        <button className="button primary" type="submit">{setup ? '设置并登录' : '登录'}</button>
      </form>
    </section>
  );
}
