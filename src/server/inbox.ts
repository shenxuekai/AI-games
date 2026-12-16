import { achievements, type Progress } from '../shared/ranking';
import { database } from './database.mjs';
import { FormError } from './forms';
import type { GameVersion } from './catalog';
import type { Player } from './players';
import { playStats } from './play-stats.mjs';

type Kind = 'achievement' | 'feedback' | 'rank';
type Message = { id:number; kind:Kind|'moderation'; title:string; content:string; at:number; read:number|null; slug:string|null };

// Called inside the transaction that created the event. Deduplication keys stay server-side.
export function notify(id:string, kind:Kind, source:string, title:string, content:string, slug:string|null, now:number) {
  database().prepare(`
    INSERT INTO player_messages(player_id,kind,source,title,content,slug,created_at)
    VALUES (?,?,?,?,?,?,?) ON CONFLICT(player_id,kind,source) DO NOTHING
  `).run(id,kind,source,title,content,slug,now);
}

export function notifyAchievements(id:string, before:Progress, now:number) {
  const after = playStats(database(),id);
  for (const badge of achievements) {
    if (before[badge.key] < badge.goal && after[badge.key] >= badge.goal) {
      notify(id,'achievement',badge.key+'-'+badge.goal,'解锁成就「'+badge.name+'」',
        badge.label+'已达到 '+badge.goal+'，前往个人中心查看你的徽章。',null,now);
    }
  }
}

// Only the new player's best can improve. Others move by one if this result strictly surpasses them.
// SQL RANK uses the same tie handling, score direction and ruleset as the public all-time board.
export function notifyRanking(game:GameVersion, id:string, hash:string, score:number, now:number) {
  const ascending = game.score_order==='asc';
  const better = (a:number,b:number)=>ascending ? a<b : a>b;
  const previous = database().prepare(`
    WITH best AS (
      SELECT s.player_id, ${ascending?'min':'max'}(s.score) AS score FROM valid_scores s
      JOIN ranked_rounds r ON r.token_hash=s.round_hash JOIN game_versions v ON v.id=r.version_id
      WHERE v.slug=? AND v.ruleset=? AND s.round_hash!=? GROUP BY s.player_id
    )
    SELECT player_id, score, rank() OVER (ORDER BY score ${ascending?'ASC':'DESC'}) AS rank FROM best
  `).all(game.slug,game.ruleset,hash) as unknown as {player_id:string; score:number; rank:number}[];
  const prior = previous.find(r=>r.player_id===id);
  if (prior && !better(score,prior.score)) return;
  const rank = 1 + previous.filter(r=>better(r.score,score)).length;
  const casual=game.definition && JSON.parse(game.definition).kind==='casual';
  const title = '《'+game.title+'》'+(casual?'休闲榜 · ':'')+'总榜';
  if (prior?.rank!==rank) {
    notify(id,'rank',hash,title+(prior?'排名上升':'首次上榜'),
      (prior?'从第 '+prior.rank+' 名升至第 ':'首次登上总榜，位列第 ')+rank+' 名。成绩为 '+score+' '+game.score_unit+'。',game.slug,now);
  }
  for (const r of previous) {
    if (r.player_id!==id && better(score,r.score) && (!prior || !better(prior.score,r.score))) {
      notify(r.player_id,'rank',hash,title+'排名变化',
        '你的名次从第 '+r.rank+' 名变为第 '+(r.rank+1)+' 名。再来一局，挑战个人最佳。',game.slug,now);
    }
  }
}

export function inboxSummary(player:Player) {
  const unread=database().prepare('SELECT count(*) AS n FROM player_messages WHERE player_id=? AND read_at IS NULL').get(player.id)!;
  return { nickname:player.nickname, unread:Number(unread.n) };
}

export function inbox(player:Player, requested:number) {
  const db = database();
  const totals = db.prepare('SELECT count(*) AS n, coalesce(max(id),0) AS latest FROM player_messages WHERE player_id=?').get(player.id)!;
  const pages=Math.max(1,Math.ceil(Number(totals.n)/12));
  const page=Number.isSafeInteger(requested)?Math.max(1,Math.min(requested,pages)):1;
  const items=db.prepare(`
    SELECT m.id,CASE WHEN m.kind='feedback' AND m.source LIKE 'moderation:%' THEN 'moderation' ELSE m.kind END AS kind,
      m.title,m.content,m.created_at AS at,m.read_at AS read,
      CASE WHEN g.current_version IS NOT NULL AND coalesce(o.hidden,0)=0 THEN g.slug END AS slug
    FROM player_messages m LEFT JOIN games g ON m.slug=g.slug LEFT JOIN game_operations o ON o.slug=m.slug
    WHERE m.player_id=? ORDER BY m.id DESC LIMIT 12 OFFSET ?
  `).all(player.id,12*(page-1)) as unknown as Message[];
  return { ...inboxSummary(player),page,pages,total:Number(totals.n),latest:Number(totals.latest),items };
}

export function markRead(player:Player, body:Record<string,unknown>) {
  if (body.nickname!==player.nickname) throw new FormError('账号已切换，请刷新。',409);
  const {id,action}=body;
  if ((action!=='one' && action!=='through') ||
      typeof id!=='number' || !Number.isSafeInteger(id) || id<=0) throw new FormError('消息参数无效。');
  const db=database();
  if (!db.prepare('SELECT 1 FROM player_messages WHERE id=? AND player_id=?').get(id,player.id)) {
    throw new FormError('消息不存在。',404);
  }
  // Keep messages that arrived after this page was opened unread.
  db.prepare(`UPDATE player_messages SET read_at=? WHERE player_id=? AND read_at IS NULL AND id ${action==='one'?'=':'<='} ?`)
    .run(Date.now(),player.id,id);
  return inbox(player,typeof body.page==='number'?body.page:1);
}
