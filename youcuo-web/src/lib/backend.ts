import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { connection } from 'next/server';
import { adminSessionCookie, hasAdmin, isAdmin } from '@arcade-server/admin';
import {
  allVersions, categories, currentVersions, emptyVersionFields, findVersion, gamePresentation, inputModes, publicCatalog,
  uploadSamples, versionSummary,
} from '@arcade-server/catalog';
import { frontendOrigin } from '@arcade-server/config.mjs';
import { describeGame } from '@arcade-server/game-traits.mjs';
import { collection } from '@arcade-server/collection.mjs';
import { dashboardStats, type Period } from '@arcade-server/dashboard';
import { feedbackPage } from '@arcade-server/feedback';
import { database } from '@arcade-server/database.mjs';
import { packageReport } from '@arcade-server/package-report.mjs';
import { qualityReport, recommendationWeight } from '@arcade-server/game-quality.mjs';
import { moderationPage } from '@arcade-server/ratings';
import { editorialPosts, playerDirectory, publicNews } from '@arcade-server/site-operations';
import type { Game } from './game';

export const siteUrl = new URL(frontendOrigin);

// React cache is scoped to a render. Never send raw visit metrics to the public game components.
const signals = cache(() => new Map(qualityReport(database()).map(row => [row.slug, row])));

export const loadCatalog = cache(async (): Promise<Game[]> => {
  await connection();
  const scores = signals();
  return publicCatalog().map(game => {
    const row = scores.get(game.slug);
    if (!row) return game;
    const { average, votes, likes, label } = row;
    return { ...game, traits:describeGame(game), community:{ average, votes, likes, label } };
  });
});

export function recommended(games: Game[], anchor?: Game) {
  const scores = signals();
  const weight = (game: Game) => {
    const similarity = anchor ? Number(game.category === anchor.category) * 6
      + Number(game.inputMode === anchor.inputMode) * 3 + Number(!!game.ranking === !!anchor.ranking) : 0;
    return recommendationWeight(scores.get(game.slug)?.score, similarity);
  };
  return games.filter(g => g.slug !== anchor?.slug).sort((a,b) => weight(b) - weight(a));
}

const signedInAdmin = cache(async () => isAdmin((await cookies()).get(adminSessionCookie)?.value));

export async function loadNews(kind='',page=1,size=12) {
  await connection();
  return publicNews(kind,page,size);
}

export async function adminPlayers(query:string,status:string,page:number) {
  if (!await signedInAdmin()) return null;
  return playerDirectory(query,status,page);
}

export async function adminSite(page:number) {
  if (!await signedInAdmin()) return null;
  return editorialPosts(page);
}

export async function adminRatings(slug:string, status:string, page:number) {
  if (!await signedInAdmin()) return null;
  const games = [...signals().values()];
  return { games, reviews: moderationPage(slug, status, page) };
}

export async function adminSession() {
  return { signedIn: await signedInAdmin(), setup: !hasAdmin() };
}

export async function adminDashboard(days: Period, page: number) {
  if (!await signedInAdmin()) return null;
  return dashboardStats(days, page);
}

export async function adminLibrary() {
  if (!await signedInAdmin()) return null;
  return {
    categories, inputModes,
    games: currentVersions().map(v => ({
      ...gamePresentation(v, true), hidden: !!v.hidden, published: v.published_at,
    })),
  };
}

export async function adminFeedback(filter: { status: string; kind: string; slug: string }, page: number) {
  if (!await signedInAdmin()) return null;
  return {
    ...feedbackPage(filter, page),
    games: currentVersions().map(({ slug, title }) => ({ slug, title })),
  };
}

const kitExamples = [
  {mode:'sequence',title:'星序花园',description:'按顺序找到六颗星，点亮整座花园。',instructions:'从 1 依次点到 6，全部点亮后结算，每颗星 1 分。'},
  {mode:'path',title:'晨光小径',description:'穿过岩石间的小径，用尽量少的步数走到太阳处。',instructions:'点击星星上下左右相邻的格子移动，避开方形岩石。到达太阳后按步数结算。'},
  {mode:'pairs',title:'贝壳寻双',description:'在六张卡片中找出三对相同的图案。',instructions:'每轮翻开两张卡片，图案相同就保留。找出三对后按翻牌轮次结算。'},
] as const;

export async function adminCatalog(sample: string) {
  if (!await signedInAdmin()) return null;
  const kit=kitExamples.find(k=>'kit-'+k.mode===sample);
  return {
    mode:kit?.mode ?? 'auto' as const,
    fields: { ...emptyVersionFields, ...uploadSamples.get(sample), ...(kit && {
      title:kit.title,slug:sample,description:kit.description,instructions:kit.instructions,
      input_mode:'触屏 / 鼠标',category:kit.mode==='sequence'?'休闲':'解谜',
    }) },
    categories,
    inputModes,
    versions: allVersions().map(versionSummary),
    samples: Array.from(uploadSamples, ([id, { title }]) => ({
      id, title:id.startsWith('season-')?title+' · 挑战版':title, series: id.startsWith('season-')||collection.some(g => g.fields.slug === id),
    })),
  };
}

export async function adminPreview(id: string) {
  if (!await signedInAdmin()) return null;

  const version = findVersion(id);
  if (!version) return null;
  const db=database();
  const source=db.prepare('SELECT html FROM game_versions WHERE id=?').get(id)!;
  const assets=db.prepare('SELECT path, body FROM game_version_files WHERE version_id=?').all(id);
  const report=packageReport(Buffer.from(source.html as Uint8Array).toString('utf8'),
    new Map(assets.map(row=>[String(row.path),Buffer.from(row.body as Uint8Array)])));
  return { game: gamePresentation(version, true), version: versionSummary(version), report };
}
