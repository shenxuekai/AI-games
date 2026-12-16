import { randomBytes, randomUUID } from 'node:crypto';
import { hashPassword, matchesPassword, tokenHash } from './auth-crypto';
import { frontendOrigin } from './config.mjs';
import { database } from './database.mjs';
import { FormError } from './forms';
import { limitedLogin } from './rate-limits';
import { atomic, bindEmail, mailOptions, redeemCode, requireCodeFields } from './mail-codes.mjs';

const sessionSeconds = 7 * 24 * 60 * 60;
const missingAccount = { salt: '0'.repeat(32), digest: '0'.repeat(128) };
const lan = process.env.AIGAMES_LAN_MODE === '1';
export const playerSessionCookie = lan ? 'youxia_lan_player' : 'youxia_player';
export const playerCookieOptions = {
  path: lan ? '/api/play' : '/', httpOnly: true, sameSite: 'lax', maxAge: sessionSeconds, secure: frontendOrigin.startsWith('https:'),
} as const;

export interface Player {
  id: string;
  nickname: string;
}

function seen(id:string, now:number) {
  database().prepare(`
    INSERT INTO player_status(player_id,last_seen) VALUES (?,?)
    ON CONFLICT(player_id) DO UPDATE SET last_seen=excluded.last_seen
    WHERE player_status.disabled=0 AND coalesce(player_status.last_seen,0)<=excluded.last_seen-60000
  `).run(id,now);
}

export function currentPlayer(token: string | undefined, touch=true) {
  if (!token) return undefined;
  const now = Date.now();
  const result = database().prepare(`
    SELECT p.id, p.nickname, ps.last_seen,d.last_seen AS device_seen FROM player_sessions s JOIN players p ON p.id = s.player_id
    LEFT JOIN player_status ps ON ps.player_id=p.id
    LEFT JOIN player_devices d ON d.session_hash=s.token_hash
    WHERE s.token_hash = ? AND s.expires_at > ? AND coalesce(ps.disabled,0)=0
  `).get(tokenHash(token), now);
  if (!result) return undefined;
  const id=String(result.id);
  if (touch && Number(result.last_seen)<now-60000) seen(id,now);
  if (touch && Number(result.device_seen)<now-60000) {
    database().prepare(`
      INSERT INTO player_devices(session_hash,device_id,label,issued_at,last_seen)
      SELECT token_hash,?,'旧版登录',expires_at-?,? FROM player_sessions WHERE token_hash=?
      ON CONFLICT(session_hash) DO UPDATE SET last_seen=excluded.last_seen
    `).run(randomUUID(),sessionSeconds*1000,now,tokenHash(token));
  }
  return {id, nickname:String(result.nickname)};
}

export function validatePassword(password:unknown) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 128) {
    throw new FormError('请输入 12 到 128 个字符的口令。');
  }
  return password;
}

function credentials(body: Record<string, unknown>) {
  const nickname = typeof body.nickname === 'string' ? body.nickname.trim().normalize('NFKC') : '';
  if (!/^[\p{L}\p{N}][\p{L}\p{N}_-]{1,19}$/u.test(nickname)) {
    throw new FormError('昵称须为 2 到 20 个字母、汉字、数字、下划线或连字符，并以字母或数字开头。');
  }
  const password = validatePassword(body.password);
  return { nickname, loginName: nickname.toLowerCase(), password };
}

export async function registerPlayer(body: Record<string, unknown>) {
  const { nickname, loginName, password } = credentials(body);
  const options=mailOptions();
  const verify=options.registration_verification_required || (options.enabled && !!body.email);
  if (verify) requireCodeFields(body);
  const id = randomUUID();
  const { salt, digest } = await hashPassword(password);
  const db = database();
  const create=(email?:string)=>{
    const result = db.prepare(`
      INSERT INTO players (id, login_name, nickname, salt, digest) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (login_name) DO NOTHING
    `).run(id, loginName, nickname, salt, digest);
    if (!result.changes) throw new FormError('这个昵称已经被使用。可以直接登录或换一个昵称。', 409);
    db.prepare('INSERT INTO player_registrations VALUES (?, ?)').run(id, Date.now());
    if (email) bindEmail(db,id,email,Date.now());
    return {id,nickname,verifiedDigest:digest};
  };
  return verify ? redeemCode(db,body,'registration',null,create) : atomic(db,create);
}

export async function verifyPlayer(body: Record<string, unknown>, ip: string): Promise<Player & {verifiedDigest:string}> {
  const { loginName, password } = credentials(body);
  const player = database().prepare('SELECT id, nickname, salt, digest FROM players WHERE login_name = ?')
    .get(loginName) as (Player & { salt: string; digest: string }) | undefined;
  if (!await limitedLogin('login', ip, () => matchesPassword(password, player ?? missingAccount)) || !player) {
    throw new FormError('昵称或口令有误。', 401);
  }
  return { id: player.id, nickname: player.nickname, verifiedDigest:player.digest };
}

function deviceLabel(ua:string) {
  const browser=/Edg/.test(ua)?'Edge':/Firefox|FxiOS/.test(ua)?'Firefox':/Chrome|CriOS/.test(ua)?'Chrome':/Safari/.test(ua)?'Safari':'浏览器';
  const os=/iPhone|iPad/.test(ua)?'iOS':/Android/.test(ua)?'Android':/Windows/.test(ua)?'Windows':/Macintosh/.test(ua)?'macOS':/Linux/.test(ua)?'Linux':'其他设备';
  return os+' · '+browser;
}

export function signInPlayer(player: Player & {verifiedDigest?:string}, previous: string | undefined, ua:string) {
  const db = database();
  const token = randomBytes(32).toString('base64url');
  const now = Date.now();
  db.exec('BEGIN IMMEDIATE');
  try {
    if (player.verifiedDigest && !db.prepare('SELECT 1 FROM players WHERE id=? AND digest=?').get(player.id,player.verifiedDigest)) {
      throw new FormError('口令已更新，请重新登录。',401);
    }
    if (db.prepare('SELECT 1 FROM player_status WHERE player_id=? AND disabled=1').get(player.id)) {
      throw new FormError('账号已停用，请联系管理员。', 403);
    }
    db.prepare('DELETE FROM player_sessions WHERE expires_at <= ? OR token_hash = ?')
      .run(now, previous ? tokenHash(previous) : null);
    db.prepare('INSERT INTO player_sessions (token_hash, player_id, expires_at) VALUES (?, ?, ?)')
      .run(tokenHash(token), player.id, now + sessionSeconds * 1000);
    db.prepare('INSERT INTO player_devices(session_hash,device_id,label,issued_at,last_seen) VALUES(?,?,?,?,?)')
      .run(tokenHash(token),randomUUID(),deviceLabel(ua),now,now);
    seen(player.id,now);
    db.exec('COMMIT');
  } catch(error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return token;
}

export function signOutPlayer(token: string | undefined) {
  if (token) database().prepare('DELETE FROM player_sessions WHERE token_hash = ?').run(tokenHash(token));
}
