import type { NextRequest } from 'next/server';
import { adminSessionCookie, isAdmin } from '@arcade-server/admin';
import { frontendOrigin } from '@arcade-server/config.mjs';
import { handleFeedback } from '@arcade-server/feedback';
import { FormError, readForm, textField } from '@arcade-server/forms';
import { changeVisibility, editGame, setFeatured } from '@arcade-server/operations';
import { readCover } from '@/lib/cover';
import { reviewRejection } from '@arcade-server/reviews';
import { moderateRating } from '@arcade-server/ratings';
import { changePost, setMode } from '@arcade-server/site-operations';
import { moderatePlayer, moderateScore } from '@arcade-server/conduct';
import { resolveReport } from '@arcade-server/reports';
import { saveEditorial } from '@arcade-server/editorial';

export async function POST(request: NextRequest, { params }: { params: Promise<{ action: string }> }) {
  if (request.headers.get('Origin') !== frontendOrigin || !isAdmin(request.cookies.get(adminSessionCookie)?.value)) {
    return new Response('请在本站管理后台登录后操作。', { status: 403 });
  }
  const { action } = await params;
  const destinations = new Map([
    ['collections','collections'],
    ['reports','reports'],['scores','leaderboards'],
    ['edit','library'],['visibility','library'],['featured','library'],['feedback','feedback'],
    ['review','dashboard'],['ratings','ratings'],['players','players'],['mode','site'],['posts','site'],
  ]);
  if (!destinations.has(action)) return new Response(null, { status: 404 });
  let destination = '/admin/'+destinations.get(action);
  const query = new URLSearchParams();
  for (const key of ['q', 'state', 'category', 'sort', 'status', 'kind', 'slug', 'page', 'days','player','period','board']) {
    const value = request.nextUrl.searchParams.get(key);
    if (value) query.set(key, value.slice(0, 80));
  }
  try {
    const form = await readForm(request, action === 'edit' ? 2 * 1024 * 1024 + 32768 : action === 'posts' ? 32768 : 16384);
    if (!isAdmin(request.cookies.get(adminSessionCookie)?.value)) throw new FormError('请重新登录管理后台。',403);
    if (action === 'collections') {
      saveEditorial(form);
    } else if (action === 'reports') {
      resolveReport(form);
    } else if (action === 'scores') {
      moderateScore(form);
    } else if (action === 'players') {
      moderatePlayer(form);
    } else if (action === 'posts') {
      changePost(form);
    } else if (action === 'mode') {
      setMode(form);
    } else if (action === 'ratings') {
      moderateRating(form);
    } else if (action === 'review') {
      reviewRejection(form);
    } else if (action === 'feedback') {
      handleFeedback(form);
    } else if (action === 'visibility') {
      changeVisibility(form);
    } else if (action === 'featured') {
      setFeatured(form);
    } else {
      const slug = textField(form, 'slug');
      if (/^[a-z0-9-]{1,48}$/.test(slug)) destination += '/' + slug;
      editGame(form, await readCover(form));
    }
    query.set('saved', action);
  } catch (error) {
    if (!(error instanceof FormError)) throw error;
    query.set('error', error.message.slice(0, 160));
  }
  const anchor = action === 'review' ? '#records' : action === 'ratings' ? '#moderation' : '';
  return new Response(null, {
    status: 303, headers: { Location: destination + '?' + query + anchor, 'Cache-Control': 'no-store' },
  });
}
