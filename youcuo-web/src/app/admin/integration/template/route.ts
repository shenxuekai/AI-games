import type { NextRequest } from 'next/server';
import { adminSessionCookie, isAdmin } from '@arcade-server/admin';
import { gameTemplate, templateName } from '@arcade-server/game-template.mjs';
import { makeStudioKit } from '@arcade-server/studio-kit.mjs';

export function GET(request: NextRequest) {
  if (!isAdmin(request.cookies.get(adminSessionCookie)?.value)) return new Response('请先登录管理后台。', { status: 403 });
  const params = request.nextUrl.searchParams;
  const format = params.get('format') ?? 'html';
  if (format==='kit') return new Response(new Uint8Array(makeStudioKit()),{headers:{
    'Content-Disposition':'attachment; filename="youzuoji-kit.zip"','Content-Type':'application/zip',
    'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
  }});
  try {
    const body = gameTemplate(params.get('title') ?? templateName, format);
    return new Response(new Uint8Array(body), { headers: {
      'Content-Disposition': `attachment; filename="youzuoji-starter.${format}"`,
      'Content-Type': format === 'zip' ? 'application/zip' : 'application/octet-stream',
      'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    } });
  } catch (e) {
    if (!(e instanceof TypeError)) throw e;
    return new Response(e.message, { status: 400 });
  }
}
