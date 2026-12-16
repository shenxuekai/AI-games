import { NextResponse, type NextRequest } from 'next/server';
import { maxScoreRequestBytes } from '@arcade-ranking';
import { frontendOrigin } from '@arcade-server/config.mjs';
import { sendFeedback } from '@arcade-server/feedback';
import { submitReport } from '@arcade-server/reports';
import { changeRating, ratings } from '@arcade-server/ratings';
import { discovery } from '@arcade-server/discovery';
import { weekly } from '@arcade-server/editorial';
import { database } from '@arcade-server/database.mjs';
import { issueCode,MailError,mailOptions } from '@arcade-server/mail-codes.mjs';
import { saveVisit } from '@arcade-server/visit-stats.mjs';
import { readSave, writeSave, progressFor, maxSaveBytes } from '@arcade-server/game-saves';
import { favorites, playerCenter, updateFavorites } from '@arcade-server/profile';
import { FormError, readForm, readJson } from '@arcade-server/forms';
import { accountSettings,manageAccount,ownCard,recoverAccount,saveCard } from '@arcade-server/account';
import { readAvatar } from '@/lib/cover';
import { leaderboard, recordLocalPlay, startRankedRound, submitRankedRound } from '@arcade-server/leaderboards';
import {
  currentPlayer, playerCookieOptions, playerSessionCookie, registerPlayer, signInPlayer, signOutPlayer, verifyPlayer,
} from '@arcade-server/players';
import { clientAddress, RateLimitError, takeSlot } from '@arcade-server/rate-limits';
import { inbox, inboxSummary, markRead } from '@arcade-server/inbox';
import { preferences } from '@arcade-server/preferences';

const writeActions = new Set(['save', 'register', 'login', 'logout', 'start', 'launch', 'submit', 'favorites', 'feedback', 'visit', 'ratings', 'messages', 'card','account','recover','report','email-code']);

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;

  try {
    if (action==='email-options') return reply(mailOptions());
    const summary = action==='messages' && request.nextUrl.searchParams.get('summary')==='1';
    const token=request.cookies.get(playerSessionCookie)?.value;
    const player = currentPlayer(token,!summary);
    if (action==='save') {
      const query=request.nextUrl.searchParams;
      return reply(readSave(player,query.get('game'),query.get('version')));
    }
    if (action==='account') {
      if (!player || !token) return reply({error:'请先登录玩家账号。'},401);
      return reply(accountSettings(player,token));
    }
    if (action==='messages' || action==='preferences') {
      if (!player) return reply({error:'请先登录玩家账号。'},401);
      if (action==='preferences') return reply(preferences(player));
      return reply(summary ? inboxSummary(player) : inbox(player,Number(request.nextUrl.searchParams.get('page'))));
    }
    if (action === 'favorites') return reply(favorites(player));
    if (action === 'ratings') {
      const query = request.nextUrl.searchParams;
      return reply(ratings(query.get('game'), player, Number(query.get('page'))));
    }
    if (action === 'discovery') return reply(discovery(player));
    if (action === 'weekly') return reply({event:weekly(player)});
    if (action === 'profile') {
      if (!player) return reply({ error: '请先登录玩家账号。' }, 401);
      const query = request.nextUrl.searchParams;
      return reply({...playerCenter(player, Number(query.get('page')), Number(query.get('feedback'))),card:ownCard(player),progress:progressFor(player)});
    }
    if (action !== 'board') return reply({ error: '接口未找到。' }, 404);
    return reply(leaderboard(request.nextUrl.searchParams.get('game') ?? '', player));
  } catch (error) {
    if (!(error instanceof FormError)) throw error;
    return reply({ error: error.message }, error.status);
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  if (!writeActions.has(action)) return reply({ error: '接口未找到。' }, 404);
  if (request.headers.get('Origin') !== frontendOrigin) {
    return reply({ error: '请从本站试玩页提交。' }, 403);
  }

  const token = request.cookies.get(playerSessionCookie)?.value;
  try {
    if (action === 'logout') {
      signOutPlayer(token);
      const response = reply({ player: null });
      response.cookies.set(playerSessionCookie, '', { ...playerCookieOptions, maxAge: 0 });
      return response;
    }

    const json = request.headers.get('Content-Type')?.split(';', 1)[0]?.trim().toLowerCase() === 'application/json';
    if (action==='save') {
      if (!json) throw new FormError('请使用 JSON 存档。',415);
      const player=currentPlayer(token);
      if(!player)throw new FormError('登录后可使用云存档。',401);
      const body=await readJson(request,maxSaveBytes+1024);
      if(currentPlayer(token,false)?.id!==player.id)throw new FormError('请重新登录。',401);
      takeSlot('save',player.id);
      const result=writeSave(player,body);
      return reply(result,result.conflict?409:200);
    }
    if (action === 'submit') {
      const player = currentPlayer(token);
      if (!player) return reply({ error: '登录后可以提交这局成绩。' }, 401);
      const body = json ? await readJson(request, maxScoreRequestBytes).catch((error) => {
        if (error instanceof FormError) return error;
        throw error;
      }) : new FormError('提交格式无效。', 415);
      if (currentPlayer(token,false)?.id!==player.id) return reply({error:'请重新登录。'},401);
      return reply(submitRankedRound(body, player));
    }
    const ip = clientAddress(request);
    if (action==='card' || action==='account') {
      const player=currentPlayer(token);
      if (!player || !token) return reply({error:'请先登录玩家账号。'},401);
      takeSlot('account',player.id);
      if (action==='card') {
        const form=await readForm(request,2*1024*1024+16384);
        return reply(saveCard(player,token,form,await readAvatar(form)));
      }
      if (!json) throw new FormError('提交格式无效。',415);
      const result=await manageAccount(player,token,await readJson(request,2048),ip);
      const response=reply(result);
      if ('signedOut' in result && result.signedOut) response.cookies.set(playerSessionCookie,'',{...playerCookieOptions,maxAge:0});
      return response;
    }
    if (action === 'register') takeSlot('register', ip);
    if (action === 'start' || action === 'launch') takeSlot('start', ip);
    if (!json) return reply({ error: '提交格式无效。' }, 415);
    if (action==='email-code') {
      const body=await readJson(request,2048);
      const player=body.purpose==='binding'?currentPlayer(token):undefined;
      return reply(issueCode(database(),body,ip,player),202);
    }
    if (action==='recover') return reply(await recoverAccount(await readJson(request,2048),ip));
    if (action==='report') {
      const body=await readJson(request,4096);
      const player=currentPlayer(token);
      if (!player) return reply({error:'请先登录再举报。'},401);
      takeSlot('report',player.id);
      return reply(submitReport(body,player),201);
    }
    if (action === 'messages') {
      const body=await readJson(request,1024);
      const player=currentPlayer(token);
      if (!player) return reply({error:'请先登录玩家账号。'},401);
      return reply(markRead(player,body));
    }
    if (action === 'ratings') {
      const player = currentPlayer(token);
      if (!player) return reply({ error: '请先登录再点赞或评价。' }, 401);
      takeSlot('ratings', player.id);
      const body = await readJson(request,4096);
      if (currentPlayer(token,false)?.id!==player.id) return reply({error:'请重新登录。'},401);
      return reply(changeRating(body, player));
    }
    if (action === 'visit') {
      takeSlot('visit', ip);
      if (!saveVisit(database(), await readJson(request, 1024))) throw new FormError('无效的游玩记录。');
      return reply({ ok: true });
    }
    if (action === 'feedback') {
      takeSlot('feedback', ip);
      return reply(sendFeedback(await readJson(request, 8 * 1024), currentPlayer(token)), 201);
    }
    if (action === 'favorites') {
      const player = currentPlayer(token);
      if (!player) return reply({ error: '请先登录玩家账号。' }, 401);
      const body = await readJson(request,8*1024);
      if (currentPlayer(token,false)?.id!==player.id) return reply({error:'请重新登录。'},401);
      return reply(updateFavorites(body, player));
    }
    const body = await readJson(request, 2048);
    if (action === 'launch') {
      recordLocalPlay(body.slug, currentPlayer(token));
      return reply({ ok: true });
    }
    if (action === 'start') return reply(startRankedRound(body.version, currentPlayer(token)));
    const player = await (action === 'register' ? registerPlayer(body) : verifyPlayer(body, ip));
    const response = reply({ player: { nickname: player.nickname } });
    response.cookies.set(playerSessionCookie, signInPlayer(player, token,request.headers.get('user-agent')??''), playerCookieOptions);
    return response;
  } catch (error) {
    if (!(error instanceof FormError) && !(error instanceof MailError)) throw error;
    const response = reply({ error: error.message }, error.status);
    if (error instanceof MailError && error.retryAfter) response.headers.set('Retry-After',String(error.retryAfter));
    if (error instanceof RateLimitError) response.headers.set('Retry-After', String(error.retryAfter));
    return response;
  }
}
