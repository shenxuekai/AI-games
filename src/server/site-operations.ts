import { randomUUID } from 'node:crypto';
import { database } from './database.mjs';
import { FormError, textField } from './forms';

const stale = () => new FormError('内容已经变更，请刷新后重试。', 409);
function pagination(total:number, requested:number, size:number) {
  const pages = Math.max(1,Math.ceil(total/size));
  const page = Number.isSafeInteger(requested) ? Math.min(pages,Math.max(1,requested)) : 1;
  return {total, pages, page, offset:(page-1)*size};
}

export function siteMode() {
  const setting = database().prepare('SELECT beta,revision FROM site_settings WHERE id=1').get();
  return { beta: setting ? !!setting.beta : true, revision: String(setting?.revision ?? '') };
}

export function setMode(form: FormData) {
  const mode = textField(form, 'mode');
  const revision = textField(form, 'revision');
  if (!['beta','public'].includes(mode)) throw new FormError('站点模式无效。');
  const result = database().prepare(`
    INSERT INTO site_settings(id,beta,revision) VALUES(1,?,?)
    ON CONFLICT(id) DO UPDATE SET beta=excluded.beta,revision=excluded.revision WHERE site_settings.revision=?
  `).run(Number(mode==='beta'),randomUUID(),revision);
  if (!result.changes) throw stale();
}

type Post = {
  id:number; kind:'notice'|'release'; title:string; content:string; version:string; published:number|null;
};
type EditorialPost = Post & { revision:string; updated:number };

export function publicNews(kind:string, requested:number, size=12) {
  const db = database();
  const where = " FROM site_posts WHERE published_at IS NOT NULL AND (?='' OR kind=?)";
  const filter = kind==='notice' || kind==='release' ? kind : '';
  const total = Number(db.prepare('SELECT count(*) AS n'+where).get(filter,filter)!.n);
  const paging = pagination(total,requested,size);
  const items = db.prepare('SELECT id,kind,title,content,version,published_at AS published'+where+
    ' ORDER BY published_at DESC,id DESC LIMIT ? OFFSET ?').all(filter,filter,size,paging.offset) as unknown as Post[];
  return { ...paging, items, beta:siteMode().beta };
}

export function editorialPosts(requested:number) {
  const db = database();
  const paging = pagination(Number(db.prepare('SELECT count(*) AS n FROM site_posts').get()!.n),requested,10);
  const items = db.prepare(`
    SELECT id,kind,title,content,version,published_at AS published,updated_at AS updated,revision
    FROM site_posts ORDER BY updated_at DESC,id DESC LIMIT 10 OFFSET ?
  `).all(paging.offset) as unknown as EditorialPost[];
  return { ...paging, items, ...siteMode() };
}

export function changePost(form:FormData) {
  const db = database();
  const action = textField(form,'action');
  const id = Number(textField(form,'id'));
  const revision = textField(form,'revision');
  const now = Date.now();
  if (action!=='create' && (!Number.isSafeInteger(id) || id<1 || !revision)) throw new FormError('记录无效。');
  if (action==='withdraw' || action==='publish') {
    const result = db.prepare(`
      UPDATE site_posts SET published_at=?,updated_at=?,revision=? WHERE id=? AND revision=?
    `).run(action==='publish'?now:null, now, randomUUID(), id, revision);
    if (!result.changes) throw stale();
    return;
  }
  const kind = textField(form,'kind');
  const title = textField(form,'title');
  const content = textField(form,'content');
  const version = kind==='release'?textField(form,'version'):'';
  if (!['notice','release'].includes(kind) || !title || title.length>64 || !content || content.length>2000) {
    throw new FormError('请选择类型并填写标题和正文，标题最多 64 字，正文最多 2000 字。');
  }
  if (kind==='release' && (!version || version.length>32)) throw new FormError('版本更新需填写 1 至 32 字的版本号。');
  if (action==='create') {
    db.prepare('INSERT INTO site_posts(kind,title,content,version,published_at,updated_at,revision) VALUES (?,?,?,?,?,?,?)')
      .run(kind,title,content,version,now,now,randomUUID());
  } else if (action==='edit') {
    if (!db.prepare(`
      UPDATE site_posts SET kind=?,title=?,content=?,version=?,updated_at=?,revision=? WHERE id=? AND revision=?
    `).run(kind,title,content,version,now,randomUUID(),id,revision).changes) throw stale();
  } else throw new FormError('操作无效。');
}

type Account = {
  id:string; nickname:string; created:number|null; lastSeen:number|null; disabled:number;
  muted:number; limited:number;
  reason:string; revision:string; plays:number; scores:number;
};
export function playerDirectory(query:string, status:string, requested:number) {
  const db = database();
  const condition = `
    FROM players p LEFT JOIN player_status s ON s.player_id=p.id
    LEFT JOIN player_registrations r ON r.player_id=p.id
    LEFT JOIN player_restrictions m ON m.player_id=p.id AND m.kind='mute' AND m.until_at>$now
    LEFT JOIN player_restrictions l ON l.player_id=p.id AND l.kind='scores' AND l.until_at>$now
    WHERE instr(p.login_name,$q)>0 AND ($state=-1 OR coalesce(s.disabled,0)=$state
      OR ($state=2 AND m.player_id IS NOT NULL) OR ($state=3 AND l.player_id IS NOT NULL))`;
  const params = {$q:query.normalize('NFKC').toLowerCase(),$now:Date.now(),
    $state:status==='disabled'?1:status==='active'?0:status==='mute'?2:status==='scores'?3:-1};
  const total = Number(db.prepare('SELECT count(*) AS n '+condition).get(params)!.n);
  const paging = pagination(total,requested,15);
  const items = db.prepare(`
    SELECT p.id,p.nickname,r.created_at AS created,coalesce(s.disabled,0) AS disabled,
      m.player_id IS NOT NULL AS muted,l.player_id IS NOT NULL AS limited,
      coalesce(s.reason,'') AS reason,coalesce(s.revision,'') AS revision,
      nullif(max(coalesce(s.last_seen,0), coalesce(r.created_at,0),
        coalesce((SELECT max(last_play) FROM recent_games WHERE player_id=p.id),0),
        coalesce((SELECT max(accepted_at) FROM ranked_scores WHERE player_id=p.id),0),
        coalesce((SELECT max(hour) FROM game_play_hours WHERE player_id=p.id),0)),0) AS lastSeen,
      coalesce((SELECT sum(plays) FROM game_play_hours WHERE player_id=p.id),0) AS plays,
      (SELECT count(*) FROM ranked_scores WHERE player_id=p.id) AS scores
    ${condition}
    ORDER BY p.login_name=$q DESC,lastSeen DESC,p.nickname LIMIT 15 OFFSET $offset
  `).all({...params,$offset:paging.offset}) as unknown as Account[];
  return { ...paging, items };
}
