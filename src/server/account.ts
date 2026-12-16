import { restrictionError } from './conduct';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { database } from './database.mjs';
import { FormError, textField } from './forms';
import { currentPlayer, validatePassword, type Player } from './players';
import { hashPassword, matchesPassword, tokenHash } from './auth-crypto';
import { limitedLogin, takeSlot } from './rate-limits';
import { milestones } from './discovery';
import { achievements } from '../shared/ranking';
import { personalRanks } from './profile';
import { bindEmail,cancelPlayerCodes,mailOptions,redeemCode,requireCodeFields } from './mail-codes.mjs';

type Card = {public_id:string|null; bio:string; avatar:Uint8Array|null; revision:string};
type Device = {id:string; label:string; issued:number; seen:number; expires:number; current:number};
type Secret = {salt:string; digest:string};

function transaction<T>(work:()=>T) {
  const db=database();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result=work();
    db.exec('COMMIT');
    return result;
  } catch(e) {db.exec('ROLLBACK');throw e;}
}

function picture(avatar?:Uint8Array|null) {
  return avatar?'data:image/webp;base64,'+Buffer.from(avatar).toString('base64'):null;
}
export function ownCard(player:Player) {
  const row=database().prepare('SELECT public_id,bio,avatar,revision FROM player_profiles WHERE player_id=?')
    .get(player.id) as Card|undefined;
  return {publicId:row?.public_id??null,bio:row?.bio??'',avatar:picture(row?.avatar),revision:row?.revision??''};
}

export function publicCard(publicId:string) {
  if (!/^[a-f0-9-]{36}$/.test(publicId)) return null;
  const row=database().prepare(`
    SELECT p.id,p.nickname,c.avatar,c.bio,c.revision FROM player_profiles c JOIN players p ON p.id=c.player_id
    LEFT JOIN player_status s ON s.player_id=p.id WHERE c.public_id=? AND coalesce(s.disabled,0)=0
  `).get(publicId) as {id:string;nickname:string;avatar:Uint8Array|null;bio:string;revision:string}|undefined;
  if (!row) return null;
  const stats=milestones(row.id);
  return {nickname:row.nickname,bio:row.bio,avatar:picture(row.avatar),reportKey:tokenHash('profile/'+row.revision),
    badges:achievements.filter(a=>stats[a.key]>=a.goal).map(a=>a.name),
    ranks:personalRanks(row).map(r=>({title:r.title,slug:r.slug,rank:r.overall.rank,score:r.overall.score,
      unit:r.unit,casual:r.casual,ruleset:r.ruleset,reportKey:r.overall.reportKey}))};
}

export function saveCard(player:Player, token:string, form:FormData, avatar:Buffer|undefined) {
  const bio=textField(form,'bio');
  if (bio.length>140 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(bio)) throw new FormError('简介最多 140 字，请使用普通文字。');
  const db=database();
  transaction(()=>{
    requireOwner(player,token,textField(form,'nickname'));
    const old=db.prepare('SELECT public_id,bio,avatar,revision FROM player_profiles WHERE player_id=?').get(player.id) as Card|undefined;
    if ((old?.revision??'')!==textField(form,'revision')) throw new FormError('资料已在其他页面修改，请刷新后重试。',409);
    // Turning off sharing invalidates previously shared URLs, even if later re-enabled.
    const publicId=textField(form,'visible')==='yes' ? old?.public_id??randomUUID() : null;
    if (publicId && (!old?.public_id || (avatar && !form.has('remove')) || (bio && bio!==old.bio))) {
      const error=restrictionError(player.id,'mute');
      if (error) throw error;
    }
    db.prepare(`
      INSERT INTO player_profiles(player_id,public_id,bio,avatar,revision) VALUES (?,?,?,?,?)
      ON CONFLICT(player_id) DO UPDATE SET public_id=excluded.public_id,bio=excluded.bio,
        avatar=excluded.avatar,revision=excluded.revision
    `).run(player.id,publicId,bio,form.has('remove')?null:avatar??old?.avatar??null,randomUUID());
  });
  return ownCard(player);
}

function requireOwner(player:Player, token:string, nickname:unknown) {
  if (currentPlayer(token,false)?.id!==player.id) throw new FormError('登录已失效，请重新登录。',401);
  if (nickname!==player.nickname) throw new FormError('账号发生变化，请刷新重试。',409);
}

export function accountSettings(player:Player, token:string) {
  const db=database(),now=Date.now();
  // Backfill only the current owner's still valid sessions from earlier releases.
  const legacy=db.prepare(`
    SELECT s.token_hash, s.expires_at FROM player_sessions s LEFT JOIN player_devices d ON d.session_hash=s.token_hash
    WHERE s.player_id=? AND s.expires_at>? AND d.device_id IS NULL
  `).all(player.id,now);
  for (const row of legacy) {
    db.prepare(`INSERT OR IGNORE INTO player_devices(session_hash,device_id,label,issued_at,last_seen)
      SELECT token_hash,?,'旧版登录',?,0 FROM player_sessions WHERE token_hash=?`)
      .run(randomUUID(),Number(row.expires_at)-7*86400000,row.token_hash);
  }
  const devices=db.prepare(`
    SELECT d.device_id AS id,d.label,d.issued_at AS issued,d.last_seen AS seen,s.expires_at AS expires,
      s.token_hash=? AS current FROM player_sessions s JOIN player_devices d ON s.token_hash=d.session_hash
    WHERE s.player_id=? AND s.expires_at>? ORDER BY current DESC,seen DESC
  `).all(tokenHash(token),player.id,now) as unknown as Device[];
  const recovery=db.prepare('SELECT issued_at FROM player_recovery WHERE player_id=?').get(player.id);
  const bound=db.prepare('SELECT email,verified_at FROM player_emails WHERE player_id=?').get(player.id);
  return {nickname:player.nickname,card:ownCard(player),devices,codeIssued:Number(recovery?.issued_at??0),
    mail:mailOptions(),email:bound?String(bound.email):null,verifiedAt:Number(bound?.verified_at??0)};
}

function setPassword(id:string,secret:Secret) {
  const db=database();
  cancelPlayerCodes(db,id);
  db.prepare('UPDATE players SET salt=?,digest=? WHERE id=?').run(secret.salt,secret.digest,id);
  db.prepare('DELETE FROM player_recovery WHERE player_id=?').run(id);
  db.prepare('DELETE FROM player_sessions WHERE player_id=?').run(id);
}

export async function manageAccount(player:Player,token:string,body:Record<string,unknown>,ip:string) {
  requireOwner(player,token,body.nickname);
  const db=database();
  if (body.action==='others' || body.action==='revoke') {
    return transaction(()=>{
      requireOwner(player,token,body.nickname);
      const removed=body.action==='others'
        ?db.prepare('DELETE FROM player_sessions WHERE player_id=? AND token_hash!=?').run(player.id,tokenHash(token))
        :db.prepare(`DELETE FROM player_sessions WHERE player_id=? AND token_hash!=?
          AND token_hash=(SELECT session_hash FROM player_devices WHERE device_id=?)`)
          .run(player.id,tokenHash(token),typeof body.id==='string'?body.id:'');
      if (!removed.changes && body.action==='revoke') throw new FormError('该设备已退出或无法操作。',404);
      return {removed:Number(removed.changes)};
    });
  }
  if (body.action!=='password' && body.action!=='code' && body.action!=='bind') throw new FormError('账号操作无效。');
  const current=validatePassword(body.current);
  const secret=db.prepare('SELECT salt,digest FROM players WHERE id=?').get(player.id) as Secret;
  if (!await limitedLogin('login',ip,()=>matchesPassword(current,secret))) throw new FormError('当前口令有误。',403);
  if(body.action==='bind') {
    return redeemCode(db,body,'binding',player.id,(email:string)=>{
      requireOwner(player,token,body.nickname);
      if (!db.prepare('SELECT 1 FROM players WHERE id=? AND digest=?').get(player.id,secret.digest)) throw new FormError('账号已变更，请重新登录。',401);
      bindEmail(db,player.id,email,Date.now());
      return {bound:true};
    });
  }
  if (body.action==='password' && body.password===current) throw new FormError('新旧口令不能相同。');
  const next=body.action==='password'?await hashPassword(validatePassword(body.password)):null;
  return transaction(()=>{
    requireOwner(player,token,body.nickname);
    if (!db.prepare('SELECT 1 FROM players WHERE id=? AND digest=?').get(player.id,secret.digest)) throw new FormError('账号已变更，请重新登录。',401);
    if (next) {setPassword(player.id,next);return {signedOut:true};}
    const code=randomBytes(20).toString('hex').toUpperCase();
    db.prepare(`INSERT INTO player_recovery(player_id,code_hash,issued_at) VALUES (?,?,?)
      ON CONFLICT(player_id) DO UPDATE SET code_hash=excluded.code_hash,issued_at=excluded.issued_at`)
      .run(player.id,tokenHash(code),Date.now());
    return {code:code.match(/.{8}/g)!.join('-')};
  });
}

export async function recoverAccount(body:Record<string,unknown>,ip:string) {
  takeSlot('recovery',ip);
  if(body.email!==undefined || body.email_challenge_id!==undefined || body.email_code!==undefined) {
    requireCodeFields(body);
    const next=await hashPassword(validatePassword(body.password));
    return redeemCode(database(),body,'recovery',null,(_email:string,id:string)=>{
      setPassword(id,next);
      return {reset:true};
    });
  }
  const nickname=typeof body.nickname==='string'?body.nickname.trim().normalize('NFKC').toLowerCase():'';
  const code=typeof body.code==='string'?body.code.replace(/[\s-]/g,'').toUpperCase():'';
  const password=validatePassword(body.password);
  const db=database();
  const row=db.prepare(`SELECT p.id,r.code_hash FROM players p JOIN player_recovery r ON p.id=r.player_id
    LEFT JOIN player_status s ON p.id=s.player_id WHERE p.login_name=? AND coalesce(s.disabled,0)=0`).get(nickname);
  const digest=tokenHash(code);
  const invalid=()=>new FormError('昵称或恢复码无效，请核对后重试。',400);
  if (!timingSafeEqual(Buffer.from(digest),Buffer.from(String(row?.code_hash??'0'.repeat(64)))) || !row) throw invalid();
  const secret=await hashPassword(password);
  transaction(()=>{
    const match=db.prepare(`SELECT 1 FROM player_recovery r LEFT JOIN player_status s ON r.player_id=s.player_id
      WHERE r.player_id=? AND r.code_hash=? AND coalesce(s.disabled,0)=0`).get(row.id,digest);
    if (!match) throw invalid();
    setPassword(String(row.id),secret);
  });
  return {reset:true};
}
