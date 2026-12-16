import { tokenHash } from './auth-crypto';
import { database } from './database.mjs';
import { publishedGame } from './catalog';
import { FormError, textField } from './forms';
import { boardRows,paginate,reportKey } from './standings';
import type { Player } from './players';
import { actionReason, beijingTime, changePlayer, changeReview, correctScore, playerState, record, stale, transaction, type Decision } from './conduct';

export const targets={score:'榜单成绩',review:'玩家短评',profile:'公开主页',player:'玩家账号'};
type Kind=keyof typeof targets;
type Reference={kind:Kind;target:string;resource:string;revision:string;snapshot:string;slug:string|null};
type Report=Reference & {id:number;reporter:string;reason:string;created_at:number;resolved_at:number|null;outcome:Decision|null};
type Data=Record<string,unknown>;
const changed=()=>new FormError('该内容已更改或不再公开，请刷新页面。',409);

// Resolve the owner and evidence from public data in the same transaction as the report.
// The client never supplies an internal player id, round hash or moderation revision.
function reference(body:Data):Reference {
  const {source,game,name,key}=body;
  const db=database();
  if (typeof name!=='string' || !name || Array.from(name).length>20) throw changed();
  if (source==='profile') {
    if (typeof body.publicId!=='string') throw changed();
    const card=db.prepare(`
      SELECT c.player_id,c.bio,c.revision,c.avatar IS NOT NULL AS picture
      FROM player_profiles c JOIN players p ON p.id=c.player_id LEFT JOIN player_status s ON s.player_id=p.id
      WHERE c.public_id=? AND p.nickname=? AND coalesce(s.disabled,0)=0
    `).get(body.publicId,name);
    if (!card || tokenHash('profile/'+card.revision)!==key) throw changed();
    return {kind:source,target:String(card.player_id),resource:body.publicId,revision:String(card.revision),slug:null,
      snapshot:(card.picture?'自定义头像':'默认头像')+' · '+(card.bio||'未填写简介')};
  }
  if (typeof game!=='string'||game.length>48) throw changed();
  const version=publishedGame(game);
  if (!version) throw changed();
  if (source==='review') {
    if (typeof body.at!=='number'||!Number.isSafeInteger(body.at)) throw changed();
    const comment=db.prepare(`
      SELECT r.id,r.player_id,r.revision,r.stars,r.content FROM game_reviews r JOIN players p ON p.id=r.player_id
      WHERE r.slug=? AND p.nickname=? AND r.updated_at=? AND r.hidden=0 AND r.content!=''
    `).get(game,name,body.at);
    if (!comment) throw changed();
    return {kind:source,target:String(comment.player_id),resource:String(comment.id),revision:String(comment.revision),slug:game,
      snapshot:'《'+version.title+'》'+comment.stars+' 星 · '+comment.content};
  }
  if (source==='score' && version.ranked_version && (body.period==='week'||body.period==='overall')) {
    const shared=typeof body.publicId==='string' && body.period==='overall' ? db.prepare(`
      SELECT c.player_id FROM player_profiles c JOIN players p ON p.id=c.player_id
      LEFT JOIN player_status s ON s.player_id=c.player_id
      WHERE c.public_id=? AND p.nickname=? AND coalesce(s.disabled,0)=0
    `).get(body.publicId,name) : null;
    if (body.publicId && !shared) throw changed();
    const row=boardRows(version,Date.now(),body.period==='week',shared?String(shared.player_id):undefined)
      .find(item=>item.nickname===name && reportKey(item)===key);
    if (!row) throw changed();
    return {kind:source,target:row.player_id,resource:row.round_hash,revision:row.revision,slug:game,
      snapshot:'《'+version.title+'》'+version.ruleset+' · '+(body.period==='week'?'本周榜':'总榜')+
        ' 第 '+row.rank+' 名 · '+row.score+' '+version.score_unit+' · '+beijingTime(row.accepted_at)+' · 局号 '+row.round_hash.slice(0,8)};
  }
  throw new FormError('请选择要举报的内容。');
}

export function submitReport(body:Data,player:Player) {
  if (body.nickname!==player.nickname) throw new FormError('账号已切换，请刷新。',409);
  const reason=typeof body.reason==='string'?body.reason.trim():'';
  if (!reason || reason.length>300 || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(reason)) {
    throw new FormError('请填写 1–300 字的问题说明。');
  }
  return transaction(()=>{
    const ref=reference(body);
    if (ref.target===player.id) throw new FormError('无法举报自己。');
    if (body.kind==='player') {
      ref.kind='player';
      ref.revision='';
      ref.resource=ref.target;
    } else if (body.kind!==ref.kind) throw new FormError('举报对象无效。');
    const result=database().prepare(`
      INSERT INTO player_reports(reporter,target,kind,resource,revision,slug,snapshot,reason,created_at)
      VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING
    `).run(player.id,ref.target,ref.kind,ref.resource,ref.revision,ref.slug,ref.snapshot,reason,Date.now());
    if (!result.changes) throw new FormError('该对象已有待处理的举报，请等待站内消息。',409);
    return {id:Number(result.lastInsertRowid)};
  });
}

function actionable(ref:Reference,state:ReturnType<typeof playerState>) {
  if (ref.kind==='profile') return state.publicId===ref.resource && state.cardRev===ref.revision;
  if (ref.kind==='review') return !!database().prepare(`
    SELECT 1 FROM game_reviews WHERE id=? AND player_id=? AND revision=? AND hidden=0
  `).get(ref.resource,ref.target,ref.revision);
  if (ref.kind==='score') return !!database().prepare(`
    SELECT 1 FROM valid_scores s LEFT JOIN score_decisions d ON d.round_hash=s.round_hash
    WHERE s.round_hash=? AND s.player_id=? AND coalesce(d.revision,'')=?
  `).get(ref.resource,ref.target,ref.revision);
  return true;
}

export function resolveReport(form:FormData) {
  const id=Number(textField(form,'id')),action=textField(form,'action'),reason=actionReason(form);
  if (!Number.isSafeInteger(id)||id<=0) throw new FormError('举报编号无效。');
  transaction(()=>{
    const ref=database().prepare('SELECT * FROM player_reports WHERE id=? AND resolved_at IS NULL').get(id) as Report|undefined;
    if (!ref) throw stale();
    const target=ref.target,report={id,reporter:ref.reporter};
    if (action==='dismiss'||action==='handled') {
      record({action,target,resource:ref.resource,summary:targets[ref.kind],reason,report});
      return;
    }
    if (!actionable(ref,playerState(target))) throw stale();
    if (action==='withdraw' && ref.kind==='score') return correctScore(ref.resource,ref.revision,true,reason,report);
    if (action==='hide' && ref.kind==='review') return changeReview(Number(ref.resource),ref.revision,true,reason,report);
    if ((action==='avatar'||action==='bio') && ref.kind==='profile') return changePlayer(target,action,ref.revision,0,reason,report);
    if (action==='mute'||action==='scores'||action==='disable') {
      return changePlayer(target,action,textField(form,'revision'),Number(textField(form,'hours')),reason,report);
    }
    throw new FormError('该操作与举报对象不匹配。');
  });
}

type Listed=Report&{name:string;author:string;note:string|null};
export function reportDirectory(status:string,kind:string,q:string,requested:number) {
  const db=database();
  const from=` FROM player_reports r JOIN players p ON p.id=r.target JOIN players a ON a.id=r.reporter
    LEFT JOIN moderation_log l ON l.report_id=r.id WHERE ($kind='' OR r.kind=$kind)
    AND (instr(p.login_name,$q)>0 OR instr(a.login_name,$q)>0 OR CAST(r.id AS TEXT)=$q)
    AND ($status='all' OR (r.resolved_at IS NULL)=($status='open'))`;
  const params={$kind:kind,$status:status||'open',$q:q.normalize('NFKC').toLowerCase()};
  const paging=paginate(Number(db.prepare('SELECT count(*) AS n'+from).get(params)!.n),requested,10);
  const rows=db.prepare(`SELECT r.*,p.nickname AS name,a.nickname AS author,l.reason AS note
    ${from} ORDER BY r.resolved_at IS NOT NULL,r.id DESC LIMIT 10 OFFSET $offset`)
    .all({...params,$offset:paging.offset}) as unknown as Listed[];
  const items=rows.map(row=>{
    const state=playerState(row.target);
    return {...row,state,active:actionable(row,state)};
  });
  const counts=db.prepare(`SELECT count(*) AS total, count(*) FILTER(WHERE resolved_at IS NULL) AS pending,
    count(*) FILTER(WHERE resolved_at IS NULL AND kind='score') AS scores FROM player_reports`).get()!;
  return {...paging,items,pending:Number(counts.pending),scores:Number(counts.scores),closed:Number(counts.total)-Number(counts.pending)};
}

type Audit={id:number;admin_id:number;player_id:string;name:string;action:Decision;summary:string;
  reason:string;created_at:number;until_at:number|null;report_id:number|null};
export function auditDirectory(q:string,action:string,page:number) {
  const db=database();
  const from=` FROM moderation_log l JOIN players p ON p.id=l.player_id
    WHERE (instr(p.login_name,$q)>0 OR CAST(l.report_id AS TEXT)=$q) AND ($kind='' OR l.action=$kind)`;
  const params={$q:q.normalize('NFKC').toLowerCase(),$kind:action};
  const paging=paginate(Number(db.prepare('SELECT count(*) AS n'+from).get(params)!.n),page);
  const items=db.prepare(`SELECT l.*,p.nickname AS name ${from} ORDER BY l.id DESC LIMIT 15 OFFSET $offset`)
    .all({...params,$offset:paging.offset}) as unknown as Audit[];
  return {...paging,items};
}
