import { randomBytes, randomInt, randomUUID, createHmac, timingSafeEqual, createCipheriv, createDecipheriv } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { dataDirectory } from './config.mjs';

const hour=3600000, day=24*hour, offset=8*hour;
const purposes=['registration','recovery','binding'];
const cooldown=60;

export class MailError extends Error {
  constructor(message,status=400,retryAfter=0) {
    super(message);
    this.status=status;
    this.retryAfter=retryAfter;
  }
}
const invalid=()=>new MailError('验证码不正确、已失效或已使用，请重新获取。');

export function positive(value,fallback,max,name) {
  if (!value) return fallback;
  if (!/^[1-9]\d*$/.test(value) || Number(value)>max) throw new Error(name+' 配置无效。');
  return Number(value);
}

export function mailOptions(env=process.env) {
  for(const name of ['MAIL_ENABLED','MAIL_REGISTRATION_VERIFICATION_REQUIRED']) {
    if(env[name] && !['true','false'].includes(env[name])) throw new Error(name+' 只能使用 true 或 false。');
  }
  const enabled=env.MAIL_ENABLED==='true';
  if(!enabled && env.MAIL_REGISTRATION_VERIFICATION_REQUIRED==='true') throw new Error('注册要求邮箱验证，请启用邮件服务。');
  return {enabled,registration_verification_required:enabled && env.MAIL_REGISTRATION_VERIFICATION_REQUIRED!=='false',
    code_expires_in:60*positive(env.MAIL_CODE_MINUTES,10,60,'MAIL_CODE_MINUTES'),resend_after:cooldown};
}

export function normalizeEmail(value) {
  const email=typeof value==='string'?value.trim().toLowerCase():'';
  const [local,domain,...rest]=email.split('@');
  if(email.length>254 || !domain || rest.length || !local || local.length>64 ||
    !/^[a-z0-9!#$%&'*+/=?^_{}|~-]+(?:\.[a-z0-9!#$%&'*+/=?^_{}|~-]+)*$/.test(local) ||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)) {
    throw new MailError('请输入有效的邮箱地址。');
  }
  return email;
}

// Shared by the Next.js server and the delivery worker, outside the SQLite backup.
let material;
export function mailKeys() {
  if (material) return material;
  mkdirSync(dataDirectory,{recursive:true});
  const file=join(dataDirectory,'.mail-key');
  let master;
  try {master=readFileSync(file);}
  catch(error) {
    if (error.code!=='ENOENT') throw error;
    try {writeFileSync(file,randomBytes(32),{flag:'wx',mode:0o600});}
    catch(writeError) {if(writeError.code!=='EEXIST') throw writeError;}
    master=readFileSync(file);
  }
  if(master.length!==32) throw new Error('邮件验证码密钥无效，请检查数据目录。');
  const derive=label=>createHmac('sha256',master).update(label).digest();
  material={mac:derive('youzuoji/mail/mac/v1'),cipher:derive('youzuoji/mail/outbox/v1')};
  return material;
}

const mac=(...parts)=>createHmac('sha256',mailKeys().mac).update(JSON.stringify(parts)).digest('hex');
export const formatCode=n=>String(n).padStart(6,'0');

function encrypt(id,email,code) {
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',mailKeys().cipher,iv);
  cipher.setAAD(Buffer.from(id));
  const encrypted=Buffer.concat([cipher.update(JSON.stringify({email,code})),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),encrypted]);
}
export function decryptJob(id,data) {
  const cipher=createDecipheriv('aes-256-gcm',mailKeys().cipher,data.subarray(0,12));
  cipher.setAAD(Buffer.from(id));
  cipher.setAuthTag(data.subarray(12,28));
  return JSON.parse(Buffer.concat([cipher.update(data.subarray(28)),cipher.final()]).toString('utf8'));
}

export function atomic(db,work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result=work();
    db.exec('COMMIT');
    return result;
  } catch(error) {db.exec('ROLLBACK');throw error;}
}

function checkLimits(db,emailKey,ipKey,now) {
  const daily=positive(process.env.MAIL_DAILY_LIMIT,100,10000000,'MAIL_DAILY_LIMIT');
  const midnight=Math.floor((now+offset)/day)*day-offset;
  const last=db.prepare('SELECT created_at FROM email_challenges WHERE email_key=? ORDER BY created_at DESC LIMIT 1 OFFSET ?');
  const fifth=last.get(emailKey,4);
  const recent=last.get(emailKey,0);
  const thirtieth=db.prepare('SELECT created_at FROM email_challenges WHERE ip_key=? ORDER BY created_at DESC LIMIT 1 OFFSET 29').get(ipKey);
  const total=db.prepare('SELECT count(*) AS n FROM email_challenges WHERE created_at>=?').get(midnight);
  const until=Math.max(recent?recent.created_at+cooldown*1000:0,fifth?fifth.created_at+hour:0,
    thirtieth?thirtieth.created_at+hour:0,total.n>=daily?midnight+day:0);
  if (until>now) throw new MailError('验证码申请过于频繁，请稍后重试。',429,Math.ceil((until-now)/1000));
}

// Quota, retirement of a previous code and encrypted queue insertion are one SQLite write.
/** @param {{id:string}|null} [player] */
export function issueCode(db,body,ip,player=null,now=Date.now()) {
  const options=mailOptions();
  if(!options.enabled) throw new MailError('邮件服务暂未启用。',503);
  const {purpose}=body;
  if(!purposes.includes(purpose)) throw new MailError('验证码用途无效。');
  if(purpose==='binding' && !player) throw new MailError('请先登录玩家账号。',401);
  const email=normalizeEmail(body.email),key=mac('email',email),ipKey=mac('ip',ip);
  return atomic(db,()=>{
    checkLimits(db,key,ipKey,now);
    const owner=db.prepare('SELECT e.player_id,coalesce(s.disabled,0) AS disabled FROM player_emails e LEFT JOIN player_status s ON s.player_id=e.player_id WHERE e.email=?').get(email);
    if(purpose==='binding' && db.prepare('SELECT 1 FROM player_emails WHERE player_id=?').get(player.id)) {
      throw new MailError('你的账号已经绑定邮箱。',409);
    }
    const target=purpose==='binding'?player.id:purpose==='recovery'?owner?.player_id??null:null;
    const eligible=purpose==='recovery'?!!owner&&!owner.disabled:!owner;
    const id=randomUUID(),code=formatCode(randomInt(1000000));
    const digest=mac('code',id,key,purpose,target,code);
    db.prepare('UPDATE email_challenges SET invalidated_at=? WHERE email_key=? AND purpose=? AND invalidated_at IS NULL AND consumed_at IS NULL')
      .run(now,key,purpose);
    db.prepare('INSERT INTO email_challenges(id,email_key,ip_key,purpose,player_id,digest,created_at,expires_at,delivery,payload,due_at,invalidated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(id,key,ipKey,purpose,target,digest,now,now+1000*options.code_expires_in,
        eligible?'pending':'skipped',eligible?encrypt(id,email,code):null,now,eligible?null:now);
    return {status:'accepted',challenge_id:id,expires_in:options.code_expires_in,resend_after:cooldown};
  });
}

export function requireCodeFields(body) {
  if (typeof body.email_challenge_id!=='string'||typeof body.email_code!=='string'||!body.email_code) throw invalid();
  return normalizeEmail(body.email);
}

export function bindEmail(db,id,email,now) {
  if(!db.prepare('INSERT INTO player_emails(player_id,email,verified_at) VALUES (?,?,?) ON CONFLICT DO NOTHING').run(id,email,now).changes) {
    throw new MailError('邮箱已绑定，无法继续本次操作。',409);
  }
}

export function cancelPlayerCodes(db,id) {
  db.prepare('UPDATE email_challenges SET invalidated_at=? WHERE player_id=? AND consumed_at IS NULL AND invalidated_at IS NULL').run(Date.now(),id);
}

// A bad guess commits its counter. Throwing from work rolls the claim back with the account write.
export function redeemCode(db,body,purpose,bindingPlayer,work) {
  if(!mailOptions().enabled) throw new MailError('邮件服务暂未启用。',503);
  const email=requireCodeFields(body),id=body.email_challenge_id,code=body.email_code;
  const result=atomic(db,()=>{
    const now=Date.now();
    const row=db.prepare('SELECT * FROM email_challenges WHERE id=? AND consumed_at IS NULL AND invalidated_at IS NULL AND failures<5 AND expires_at>?')
      .get(id,now);
    if (!row || row.purpose!==purpose || row.email_key!==mac('email',email) ||
        (purpose==='binding' && (!bindingPlayer || bindingPlayer!==row.player_id))) return invalid();
    const expected=mac('code',id,row.email_key,purpose,row.player_id,code);
    if (!/^\d{6}$/.test(code) || !timingSafeEqual(Buffer.from(expected,'hex'),Buffer.from(row.digest,'hex'))) {
      db.prepare('UPDATE email_challenges SET failures=failures+1,invalidated_at=CASE WHEN failures>=4 THEN ? ELSE NULL END WHERE id=?').run(now,id);
      return invalid();
    }
    if(purpose==='recovery' && !db.prepare('SELECT 1 FROM player_emails e LEFT JOIN player_status s ON e.player_id=s.player_id WHERE e.player_id=? AND e.email=? AND coalesce(s.disabled,0)=0')
      .get(row.player_id,email)) return invalid();
    if(!db.prepare('UPDATE email_challenges SET consumed_at=? WHERE id=? AND consumed_at IS NULL AND invalidated_at IS NULL').run(now,id).changes) return invalid();
    return work(email,row.player_id,now);
  });
  if(result instanceof MailError) throw result;
  return result;
}
