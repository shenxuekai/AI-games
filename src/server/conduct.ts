import { randomUUID } from 'node:crypto';
import { database } from './database.mjs';
import { FormError,textField } from './forms';
import { notify } from './inbox';
import { cancelPlayerCodes } from './mail-codes.mjs';

export const labels={
  withdraw:'撤销成绩',restore:'恢复成绩',hide:'隐藏评价',show:'恢复评价',
  avatar:'清除头像',bio:'清除简介',mute:'临时禁言',unmute:'解除禁言',
  scores:'限制上榜',unscores:'解除上榜限制',disable:'停用账号',enable:'恢复账号',
  dismiss:'未发现违规',handled:'已另行处理',check:'核对异常提交',
};
export type Decision=keyof typeof labels;
export const decisionLabel=(action:Decision)=>labels[action];

export const stale=()=>new FormError('内容或处理状态已变更，请刷新后重新核对。',409);

export function transaction<T>(work:()=>T):T {
  const db=database();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result=work();
    db.exec('COMMIT');
    return result;
  } catch (error) {db.exec('ROLLBACK');throw error;}
}

export function restrictionError(player:string,kind:'mute'|'scores') {
  const row=database().prepare('SELECT until_at FROM player_restrictions WHERE player_id=? AND kind=? AND until_at>?')
    .get(player,kind,Date.now());
  if (!row) return null;
  return new FormError((kind==='mute'?'当前处于禁言期，暂不能发布或修改内容':'暂时无法提交成绩，仍可自由试玩')+
    '。预计解除时间为北京时间 '+beijingTime(Number(row.until_at))+'。',403);
}

export function beijingTime(ms:number) {
  return new Date(ms+8*3600000).toISOString().slice(0,19).replace('T',' ');
}

export function actionReason(form:FormData,fallback='') {
  const reason=textField(form,'reason')||fallback;
  if (!reason || reason.length>160 || /[\x00-\x1f]/.test(reason)) throw new FormError('请填写 1–160 字的内部处理说明。');
  return reason;
}

export type CaseRef={id:number;reporter:string};
type Event={
  target:string;action:Decision;resource:string;summary:string;reason:string;
  until?:number;report?:CaseRef;message?:string;slug?:string;
};

// Management replies use the inbox's existing feedback channel and a reserved source namespace.
// Neither the reporter identity nor the admin's internal notes are included in either notification.
export function record(event:Event) {
  const db=database(),now=Date.now();
  const {target,action,resource,summary,reason,report,until,slug}=event;
  const entry=db.prepare(`
    INSERT INTO moderation_log(admin_id,player_id,action,resource,summary,reason,created_at,until_at,report_id)
    VALUES(1,?,?,?,?,?,?,?,?)
  `).run(target,action,resource,summary,reason,now,until??null,report?.id??null);
  const source='moderation:'+entry.lastInsertRowid;
  if (event.message) notify(target,'feedback',source,labels[action],event.message,slug??null,now);
  if (report) {
    if (!db.prepare('UPDATE player_reports SET outcome=?,resolved_at=? WHERE id=? AND resolved_at IS NULL')
      .run(action,now,report.id).changes) throw stale();
    const result=action==='dismiss'?'本次核查未发现违规。':action==='handled'?'相关问题已另行处理。':'经核实，管理员已采取相应措施。';
    notify(report.reporter,'feedback',source,'举报 #'+report.id+' 已处理',result+'感谢你的反馈。',null,now);
  }
}

export function correctScore(hash:string,revision:string,withdraw:boolean,reason:string,report?:CaseRef) {
  const db=database();
  const score=db.prepare(`
    SELECT s.player_id,s.score,s.accepted_at,v.slug,v.title,v.score_unit,v.ruleset,
      coalesce(d.revision,'') AS revision,coalesce(d.withdrawn,0) AS withdrawn
    FROM ranked_scores s JOIN ranked_rounds t ON t.token_hash=s.round_hash
    JOIN game_versions v ON v.id=t.version_id LEFT JOIN score_decisions d ON d.round_hash=s.round_hash
    WHERE s.round_hash=?
  `).get(hash);
  if (!score || score.revision!==revision || !!score.withdrawn===withdraw) throw stale();
  db.prepare(`
    INSERT INTO score_decisions(round_hash,withdrawn,revision) VALUES(?,?,?)
    ON CONFLICT(round_hash) DO UPDATE SET withdrawn=excluded.withdrawn, revision=excluded.revision
  `).run(hash,Number(withdraw),randomUUID());
  const summary='《'+score.title+'》'+score.ruleset+' · '+score.score+' '+score.score_unit+' · '+beijingTime(Number(score.accepted_at));
  record({target:String(score.player_id),action:withdraw?'withdraw':'restore',resource:hash,reason,
    summary:summary+' · 局号 '+hash.slice(0,8),report,slug:String(score.slug),
    message:summary+' 的成绩已'+(withdraw?'撤销':'恢复')+'。名次按有效成绩重新计算。'});
}

export function changeReview(id:number,revision:string,hide:boolean,reason:string,report?:CaseRef) {
  const db=database();
  const row=db.prepare(`SELECT r.player_id,r.slug,v.title FROM game_reviews r
    JOIN games g ON g.slug=r.slug JOIN game_versions v ON v.id=g.current_version WHERE r.id=?`).get(id);
  if (!row || !db.prepare(`
    UPDATE game_reviews SET hidden=?,revision=? WHERE id=? AND revision=? AND hidden!=?
  `).run(Number(hide),randomUUID(),id,revision,Number(hide)).changes) {
    throw new FormError('这条评价已经更新，请重新读取后再操作。',409);
  }
  const summary='《'+row.title+'》的评价';
  record({target:String(row.player_id),action:hide?'hide':'show',resource:String(id),summary,reason,report,
    message:summary+(hide?'已隐藏，不再计入公开评分。':'已恢复展示。'),slug:String(row.slug)});
}

type PlayerState={
  id:string;nickname:string;disabled:number;accountRev:string;cardRev:string;publicId:string|null;
  avatar:Uint8Array|null;bio:string;muteRev:string;scoreRev:string;muteUntil:number;scoreUntil:number;
};
export function playerState(id:string) {
  const state=database().prepare(`
    SELECT p.id,p.nickname,coalesce(s.disabled,0) AS disabled,coalesce(s.revision,'') AS accountRev,
      coalesce(c.revision,'') AS cardRev,c.public_id AS publicId,c.avatar,coalesce(c.bio,'') AS bio,
      coalesce(m.revision,'') AS muteRev,coalesce(m.until_at,0) AS muteUntil,
      coalesce(b.revision,'') AS scoreRev,coalesce(b.until_at,0) AS scoreUntil
    FROM players p LEFT JOIN player_status s ON s.player_id=p.id
    LEFT JOIN player_profiles c ON c.player_id=p.id AND c.public_id IS NOT NULL AND coalesce(s.disabled,0)=0
    LEFT JOIN player_restrictions m ON m.player_id=p.id AND m.kind='mute'
    LEFT JOIN player_restrictions b ON b.player_id=p.id AND b.kind='scores'
    WHERE p.id=?
  `).get(id) as PlayerState|undefined;
  if (!state) throw stale();
  return {...state,avatar:state.avatar?'data:image/webp;base64,'+Buffer.from(state.avatar).toString('base64'):null};
}

export function changePlayer(id:string,action:string,revision:string,hours:number,reason:string,report?:CaseRef) {
  const db=database(),state=playerState(id),next=randomUUID();
  const common={target:id,resource:id,reason,report};
  if (action==='disable'||action==='enable') {
    const disable=action==='disable';
    if (state.accountRev!==revision || !!state.disabled===disable) throw stale();
    db.prepare(`
      INSERT INTO player_status(player_id,disabled,reason,revision) VALUES(?,?,?,?)
      ON CONFLICT(player_id) DO UPDATE SET disabled=excluded.disabled,reason=excluded.reason,revision=excluded.revision
    `).run(id,Number(disable),disable?reason:'',next);
    if (disable) {
      db.prepare('DELETE FROM player_sessions WHERE player_id=?').run(id);
      cancelPlayerCodes(db,id);
    }
    record({...common,action,summary:'玩家账号',message:disable?'账号已被管理员停用，所有登录设备已退出。':'账号已恢复使用。'});
    return;
  }
  if (action==='avatar'||action==='bio') {
    if (!state.publicId || !state[action] || state.cardRev!==revision) throw stale();
    db.prepare(`UPDATE player_profiles SET ${action==='avatar'?'avatar=NULL':"bio=''"},revision=? WHERE player_id=?`).run(next,id);
    record({...common,action,summary:'公开主页',message:'管理员已清除你的'+(action==='avatar'?'头像':'简介')+'。请检查公开资料后再更新。'});
    return;
  }
  if (action!=='mute' && action!=='unmute' && action!=='scores' && action!=='unscores') throw new FormError('无效的管理操作。');
  const now=Date.now();
  const mute=action==='mute'||action==='unmute';
  const release=action==='unmute'||action==='unscores';
  if ((mute?state.muteRev:state.scoreRev)!==revision || ((mute?state.muteUntil:state.scoreUntil)>now)!==release) throw stale();
  if (!release && ![1,24,72,168,720].includes(hours)) throw new FormError('请选择限制时长。');
  const until=release?0:now+hours*3600000;
  db.prepare(`
    INSERT INTO player_restrictions(player_id,kind,until_at,revision) VALUES(?,?,?,?)
    ON CONFLICT(player_id,kind) DO UPDATE SET until_at=excluded.until_at,revision=excluded.revision
  `).run(id,mute?'mute':'scores',until,next);
  const summary=mute?'发布评价和公开资料':'提交榜单成绩';
  record({...common,action,summary,until:until||undefined,message:release?'已解除限制，可以继续'+summary+'。':
    '北京时间 '+beijingTime(until)+' 前暂停'+summary+'。期间仍可正常试玩。'});
}

export function moderatePlayer(form:FormData) {
  const action=textField(form,'action');
  const fallback=action==='enable'?'管理员复核后恢复账号':action==='disable'?'管理员手动停用账号':'';
  transaction(()=>changePlayer(textField(form,'id'),action,textField(form,'revision'),Number(textField(form,'hours')),actionReason(form,fallback)));
}

export function moderateScore(form:FormData) {
  const action=textField(form,'action');
  if (action!=='withdraw'&&action!=='restore') throw new FormError('成绩操作无效。');
  transaction(()=>correctScore(textField(form,'score'),textField(form,'revision'),action==='withdraw',actionReason(form)));
}
