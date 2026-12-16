import { database } from './database.mjs';
import { FormError, textField } from './forms';
import type { Player } from './players';
import { notify } from './inbox';

export function sendFeedback(body: Record<string, unknown>, player?: Player) {
  const content = typeof body.content === 'string' ? body.content.trim() : '';
  if (body.kind !== 'bug' && body.kind !== 'suggestion') throw new FormError('请选择反馈类型。');
  if (!content || content.length > 1000) throw new FormError('请填写 1–1000 字的反馈内容。');
  const now = Date.now();
  // Keep the actual version in case the operator published an update while the game was running.
  const result = database().prepare(`
    INSERT INTO game_feedback (version_id, player_id, kind, content, created_at, updated_at)
    SELECT v.id, ?, ?, ?, ?, ? FROM game_versions v JOIN games g ON g.slug = v.slug
    LEFT JOIN game_operations o ON o.slug = g.slug
    WHERE v.id = ? AND v.published_at IS NOT NULL AND g.current_version IS NOT NULL AND coalesce(o.hidden, 0) = 0
  `).run(player?.id ?? null, body.kind, content, now, now, typeof body.version === 'string' ? body.version : '');
  if (!result.changes) throw new FormError('游戏暂不可用，请刷新后重试。', 409);
  return { id: Number(result.lastInsertRowid), tracked: !!player };
}

export function handleFeedback(form: FormData) {
  const status = textField(form, 'status');
  const reply = textField(form, 'reply');
  if (!['open', 'working', 'resolved'].includes(status) || reply.length > 500) {
    throw new FormError('请选择处理状态，回复最多 500 字。');
  }
  const db = database();
  db.exec('BEGIN IMMEDIATE');
  try {
    const previous = db.prepare(`
      SELECT f.id,f.player_id,f.reply,f.updated_at,v.title FROM game_feedback f
      JOIN game_versions v ON f.version_id=v.id WHERE f.id=? AND f.updated_at=?
    `).get(textField(form,'id'),textField(form,'updated'));
    if (!previous) throw new FormError('记录已变更，请刷新后再试。',409);
    const now = Math.max(Date.now(),Number(previous.updated_at)+1);
    db.prepare('UPDATE game_feedback SET status=?,reply=?,updated_at=? WHERE id=?').run(status,reply,now,previous.id);
    if (previous.player_id && reply && reply!==previous.reply) {
      notify(String(previous.player_id),'feedback',previous.id+'-'+now,'《'+previous.title+'》反馈收到回复',reply,null,now);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

interface Feedback {
  id: number;
  version: string;
  title: string;
  slug: string;
  nickname: string | null;
  kind: 'bug' | 'suggestion';
  content: string;
  status: 'open' | 'working' | 'resolved';
  reply: string;
  created: number;
  updated: number;
}

export function feedbackPage(filter: { player: Player } | { status: string; kind: string; slug: string }, page: number) {
  const db = database();
  const predicates: string[] = [];
  const values: string[] = [];
  if ('player' in filter) {
    predicates.push('f.player_id = ?');
    values.push(filter.player.id);
  } else {
    for (const [key, value] of [['f.status', filter.status], ['f.kind', filter.kind], ['v.slug', filter.slug]]) {
      if (value) { predicates.push(key + ' = ?'); values.push(value); }
    }
  }
  const from = `FROM game_feedback f JOIN game_versions v ON f.version_id = v.id
    LEFT JOIN players p ON p.id = f.player_id ${predicates.length ? 'WHERE ' + predicates.join(' AND ') : ''}`;
  const total = Number(db.prepare('SELECT count(*) AS n ' + from).get(...values)?.n);
  const pages = Math.max(1, Math.ceil(total / 10));
  page = Number.isSafeInteger(page) ? Math.min(pages, Math.max(1, page)) : 1;
  const items = db.prepare(`
    SELECT f.id, f.version_id AS version, v.title, v.slug, p.nickname, f.kind, f.content, f.status, f.reply,
      f.created_at AS created, f.updated_at AS updated
    ${from} ORDER BY f.id DESC LIMIT 10 OFFSET ?
  `).all(...values, (page - 1) * 10) as unknown as Feedback[];
  return { items, total, pages, page };
}
