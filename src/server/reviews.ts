import { record, transaction } from './conduct';
import { database } from './database.mjs';
import { FormError, textField } from './forms';

export function reviewRejection(form: FormData) {
  transaction(()=>saveReview(form));
}

function saveReview(form:FormData) {
  const who = textField(form, 'player');
  const slug = textField(form, 'game');
  const minute = Number(textField(form, 'minute'));
  const reason = textField(form, 'reason');
  const count = Number(textField(form, 'count'));
  const note = textField(form, 'note');
  if (!Number.isSafeInteger(minute) || !Number.isSafeInteger(count) || count <= 0 || note.length > 160) {
    throw new FormError('记录参数或处理说明无效。');
  }
  const db = database();
  const result = db.prepare(`
    INSERT INTO rejection_reviews
    SELECT minute, player_id, game_slug, reason, occurrences, ?, ? FROM score_rejections
    WHERE minute=? AND player_id=? AND game_slug=? AND reason=? AND occurrences=?
    ON CONFLICT(minute,player_id,game_slug,reason) DO UPDATE SET
      reviewed_count=excluded.reviewed_count, reviewed_at=excluded.reviewed_at, note=excluded.note
  `).run(Date.now(), note, minute, who, slug, reason, count);
  if (!result.changes) throw new FormError('记录有更新或已过期，请刷新后再核对。', 409);
  record({target:who,action:'check',resource:[minute,slug,reason].join('/'),
    summary:(slug||'未知游戏')+' · '+count+' 次拒绝',reason:note||'已核对异常记录'});
}
