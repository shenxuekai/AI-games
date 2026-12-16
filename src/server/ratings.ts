import { actionReason, changeReview, restrictionError, transaction } from './conduct';
import { randomUUID } from 'node:crypto';
import { database } from './database.mjs';
import { FormError, textField } from './forms';
import { publishedGame } from './catalog';
import type { Player } from './players';

interface Comment { nickname: string; stars: number; content: string; at: number }
interface MyReview { stars: number; content: string; at: number; revision: string; hidden: number }
interface ManagedReview extends Comment {
  id: number; slug: string; title: string; hidden: number; unavailable: number; revision: string;
}

function pagination(total: number, requested: number, size: number) {
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Number.isSafeInteger(requested) ? Math.max(1, Math.min(requested, pages)) : 1;
  return { total, pages, page, offset: (page - 1) * size };
}

function checkGame(slug: unknown): asserts slug is string {
  if (typeof slug !== 'string' || !/^[a-z0-9-]{1,48}$/.test(slug) || !publishedGame(slug)) {
    throw new FormError('游戏暂不可用。', 404);
  }
}

// Per-account fields are returned only for the cookie owner. Text-free votes stay anonymous.
export function ratings(slug: unknown, player?: Player, requested = 1) {
  checkGame(slug);
  const db = database();
  const counts = db.prepare(`
    SELECT stars, count(*) AS n, sum(content != '') AS comments
    FROM game_reviews WHERE slug = ? AND hidden = 0 GROUP BY stars
  `).all(slug);
  const distribution = [0, 0, 0, 0, 0];
  let votes = 0, points = 0, comments = 0;
  for (const row of counts) {
    distribution[Number(row.stars) - 1] = Number(row.n);
    votes += Number(row.n);
    points += Number(row.stars) * Number(row.n);
    comments += Number(row.comments);
  }
  const { total, pages, page, offset } = pagination(comments, requested, 5);
  const items = db.prepare(`
    SELECT p.nickname, r.stars, r.content, r.updated_at AS at
    FROM game_reviews r JOIN players p ON p.id = r.player_id
    WHERE r.slug = ? AND r.hidden = 0 AND r.content != ''
    ORDER BY r.updated_at DESC, r.id DESC LIMIT 5 OFFSET ?
  `).all(slug, offset) as unknown as Comment[];
  const likes = db.prepare('SELECT count(*) AS n, count(*) FILTER (WHERE player_id = ?) AS mine FROM game_likes WHERE slug = ?')
    .get(player?.id ?? null, slug)!;
  const mine = player ? db.prepare(`
    SELECT stars, content, updated_at AS at, revision, hidden FROM game_reviews WHERE player_id = ? AND slug = ?
  `).get(player.id, slug) as MyReview | undefined : undefined;
  return {
    votes, average: votes ? points / votes : null, distribution, likes: Number(likes.n),
    liked: !!likes.mine, nickname: player?.nickname ?? null, mine: mine ?? null,
    comments: { items, total, page, pages },
  };
}

const conflict = () => new FormError('这条评价已经更新，请重新读取后再操作。', 409);

export function changeRating(body: Record<string, unknown>, player: Player) {
  if (body.nickname !== player.nickname) throw new FormError('账号已切换，请刷新后重试。', 409);
  const { game, action, revision, stars, content, liked } = body;
  const db = database();
  const now = Date.now();
  // Publication, ownership and revision are checked in the same write transaction.
  db.exec('BEGIN IMMEDIATE');
  try {
    checkGame(game);
    if (action === 'like') {
      if (typeof liked !== 'boolean') throw new FormError('点赞状态无效。');
      if (liked) db.prepare('INSERT OR IGNORE INTO game_likes (player_id,slug,liked_at) VALUES (?,?,?)').run(player.id, game, now);
      else db.prepare('DELETE FROM game_likes WHERE player_id=? AND slug=?').run(player.id, game);
    } else if (action === 'delete') {
      if (typeof revision !== 'string' || !db.prepare('DELETE FROM game_reviews WHERE player_id=? AND slug=? AND revision=?')
        .run(player.id, game, revision).changes) throw conflict();
    } else if (action === 'rate') {
      const limited=restrictionError(player.id,'mute');
      if (limited) throw limited;
      if (typeof stars !== 'number' || !Number.isInteger(stars) || stars < 1 || stars > 5) {
        throw new FormError('请选择 1 到 5 星。');
      }
      if (typeof content !== 'string' || content.length > 300 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(content)) {
        throw new FormError('短评限 300 字，请检查内容。');
      }
      const text = content.trim();
      if (revision === null) {
        if (!db.prepare(`
          INSERT INTO game_reviews(player_id,slug,stars,content,updated_at,revision) VALUES (?,?,?,?,?,?)
          ON CONFLICT(player_id,slug) DO NOTHING
        `).run(player.id, game, stars, text, now, randomUUID()).changes) throw conflict();
      } else {
        // Player edits never reset the administrator's moderation decision.
        if (typeof revision !== 'string' || !db.prepare(`
          UPDATE game_reviews SET stars=?, content=?, updated_at=?, revision=?
          WHERE player_id=? AND slug=? AND revision=?
        `).run(stars, text, now, randomUUID(), player.id, game, revision).changes) throw conflict();
      }
    } else throw new FormError('评价操作无效。');
    const result = ratings(game, player, action === 'like' && typeof body.page === 'number' ? body.page : 1);
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function myRatings(player: Player) {
  return database().prepare(`
    WITH touched AS (
      SELECT slug, liked_at AS at FROM game_likes WHERE player_id=$id
      UNION ALL SELECT slug, updated_at FROM game_reviews WHERE player_id=$id
    )
    SELECT g.slug, v.title, r.stars, r.hidden, l.player_id IS NOT NULL AS liked
    FROM touched t JOIN games g ON g.slug=t.slug JOIN game_versions v ON v.id=g.current_version
    LEFT JOIN game_operations o ON o.slug=g.slug
    LEFT JOIN game_reviews r ON r.slug=g.slug AND r.player_id=$id
    LEFT JOIN game_likes l ON l.slug=g.slug AND l.player_id=$id
    WHERE coalesce(o.hidden,0)=0 GROUP BY g.slug ORDER BY max(t.at) DESC, g.slug
  `).all({ $id: player.id }) as unknown as {slug:string; title:string; liked:number; stars:number|null; hidden:number|null}[];
}

export function moderationPage(slug: string, status: string, requested: number) {
  const db = database();
  const condition = `FROM game_reviews r JOIN players p ON p.id=r.player_id
    JOIN games g ON g.slug=r.slug JOIN game_versions v ON g.current_version=v.id
    LEFT JOIN game_operations o ON o.slug=g.slug
    WHERE ($slug='' OR r.slug=$slug) AND ($hidden=-1 OR r.hidden=$hidden)`;
  const params = { $slug:slug, $hidden: status === 'hidden' ? 1 : status === 'public' ? 0 : -1 };
  const count = Number(db.prepare('SELECT count(*) AS n ' + condition).get(params)!.n);
  const { total, pages, page, offset } = pagination(count, requested, 10);
  const items = db.prepare(`
    SELECT r.id, v.title, r.slug, p.nickname, r.stars, r.content, r.updated_at AS at, r.revision,
      r.hidden, coalesce(o.hidden,0) AS unavailable
    ${condition} ORDER BY r.updated_at DESC, r.id DESC LIMIT 10 OFFSET $offset
  `).all({ ...params, $offset:offset }) as unknown as ManagedReview[];
  return { items, total, pages, page };
}

export function moderateRating(form: FormData) {
  const id = Number(textField(form, 'id'));
  const action = textField(form, 'visibility');
  if (!Number.isSafeInteger(id) || id < 1 || !['hide','restore'].includes(action)) throw new FormError('操作无效。');
  const hide=action==='hide';
  transaction(()=>changeReview(id,textField(form,'revision'),hide,actionReason(form,hide?'管理员复核后隐藏评价':'管理员复核后恢复评价')));
}
