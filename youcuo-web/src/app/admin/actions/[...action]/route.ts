import { NextResponse, type NextRequest } from 'next/server';
import { adminCookieOptions, adminSessionCookie, endSession, isAdmin, loginAdmin } from '@arcade-server/admin';
import { findVersion, publishVersion, uploadVersion, versionFieldsFrom } from '@arcade-server/catalog';
import { frontendOrigin, maxPostBytes } from '@arcade-server/config.mjs';
import { FormError, readForm, readJson } from '@arcade-server/forms';
import { scoreRankedRound } from '@arcade-server/ranked-games';
import { maxScoreRequestBytes } from '@arcade-ranking';
import { clientAddress, RateLimitError } from '@arcade-server/rate-limits';
import { siteBrand } from '@/lib/brand';
import { adminDestination } from '@/lib/admin-destination';

const noStore = { 'Cache-Control': 'no-store' };

function redirect(location: string) {
  return new NextResponse(null, { status: 303, headers: { ...noStore, Location: location } });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ action: string[] }> }) {
  if (request.headers.get('Origin') !== frontendOrigin) {
    return new Response(`请从${siteBrand.name}的管理页面操作。`, { status: 403, headers: noStore });
  }
  const { action } = await params;
  const [operation, versionId] = action;
  const formAction = action.length === 1 && ['login', 'logout', 'upload'].includes(operation);
  const publishAction = ['publish','verify'].includes(operation) && action.length === 2 && /^[a-f0-9-]{36}$/.test(versionId);
  if (!formAction && !publishAction) {
    return new Response('管理操作未找到。', { status: 404, headers: noStore });
  }

  const token = request.cookies.get(adminSessionCookie)?.value;
  const signedIn = isAdmin(token);
  const next = adminDestination(request.nextUrl.searchParams.get('next'));
  if (operation !== 'login' && !signedIn) {
    return new Response('请先登录管理后台。', { status: 403, headers: noStore });
  }

  try {
    if (operation==='verify') {
      const body=await readJson(request,maxScoreRequestBytes);
      const version=findVersion(versionId);
      if (!version?.ranked_version) throw new FormError('该版本未配置公开榜单。');
      const elapsed=typeof body.elapsed==='number'?Math.min(3600000,Math.max(0,body.elapsed)):0;
      const value=scoreRankedRound(version,body.proof,elapsed,body.score);
      if (value===null || value!==body.score) throw new FormError('成绩与记录、模板参数或允许范围不一致，请检查后重试。');
      return NextResponse.json({score:value},{headers:noStore});
    }
    if (operation === 'login') {
      const response = redirect(next ? '/admin/' + next : '/admin');
      if (!signedIn) {
        const session = await loginAdmin(await readForm(request, 8 * 1024), clientAddress(request));
        response.cookies.set(adminSessionCookie, session, adminCookieOptions);
      }
      return response;
    }

    if (operation === 'logout') {
      endSession(token);
      const response = redirect('/admin/login');
      response.cookies.set(adminSessionCookie, '', { ...adminCookieOptions, maxAge: 0 });
      return response;
    }

    if (operation === 'upload') {
      const form = await readForm(request, maxPostBytes);
      const id = await uploadVersion(versionFieldsFrom(form), form.get('bundle'));
      return redirect('/admin/games/' + id);
    }

    const version = findVersion(versionId);
    if (!version) throw new FormError('版本未找到。', 404);
    publishVersion(version);
    return redirect('/admin/games/' + version.id);
  } catch (error) {
    if (operation==='verify' && error instanceof FormError) {
      return NextResponse.json({error:error.message},{headers:noStore,status:error.status});
    }
    if (error instanceof RateLimitError) {
      return new Response(
        `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
        <title>请稍后登录</title><main><p>${error.message}</p><a href="/admin/login${next ? '?next=' + next : ''}">返回管理员登录</a></main></html>`,
        { status: 429, headers: { ...noStore, 'Content-Type': 'text/html; charset=utf-8', 'Retry-After': String(error.retryAfter) } },
      );
    }
    if (!(error instanceof FormError)) throw error;
    const page = operation === 'login' ? '/admin/login' : '/admin';
    const query = new URLSearchParams({ error: error.message.slice(0, 160) });
    if (next) query.set('next', next);
    return redirect(page + '?' + query);
  }
}
