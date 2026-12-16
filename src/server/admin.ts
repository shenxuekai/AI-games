import { randomBytes } from 'node:crypto';
import { hashPassword, matchesPassword, tokenHash } from './auth-crypto';
import { frontendOrigin } from './config.mjs';
import { database } from './database.mjs';
import { FormError } from './forms';
import { limitedLogin } from './rate-limits';

const sessionSeconds = 8 * 60 * 60;
export const adminSessionCookie = 'youxia_admin';
export const adminCookieOptions = {
  path: '/admin', httpOnly: true, sameSite: 'strict', maxAge: sessionSeconds, secure: frontendOrigin.startsWith('https:'),
} as const;

export function hasAdmin() {
  return Boolean(database().prepare('SELECT 1 FROM admin WHERE id = 1').get());
}

async function createAdmin(password: string) {
  const { salt, digest } = await hashPassword(password);
  const result = database().prepare('INSERT OR IGNORE INTO admin VALUES (1, ?, ?)').run(salt, digest);
  return result.changes === 1;
}

async function checkPassword(password: string) {
  const account = database().prepare('SELECT salt, digest FROM admin WHERE id = 1').get() as
    { salt: string; digest: string } | undefined;
  if (!account) return false;
  return matchesPassword(password, account);
}

export function isAdmin(token: string | undefined) {
  if (process.env.AIGAMES_LAN_MODE === '1') return false;
  return Boolean(token && database().prepare(
    'SELECT 1 FROM admin_sessions WHERE token_hash = ? AND expires_at > ?',
  ).get(tokenHash(token), Date.now()));
}

export async function loginAdmin(form: FormData, ip: string) {
  if (process.env.AIGAMES_LAN_MODE === '1') throw new FormError('管理后台仅限本机访问。', 403);
  const password = form.get('password');
  if (typeof password !== 'string' || password.length < 12 || password.length > 128) {
    throw new FormError('请输入 12–128 字符的口令。');
  }
  if (!hasAdmin()) {
    if (form.get('confirm') !== password) throw new FormError('两次输入的口令需要一致。');
    if (!await createAdmin(password)) throw new FormError('管理员已创建，请刷新后登录。');
  } else if (!await limitedLogin('adminLogin', ip, () => checkPassword(password))) {
    throw new FormError('口令有误，请重试。');
  }

  const token = randomBytes(32).toString('base64url');
  const now = Date.now();
  const db = database();
  db.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?').run(now);
  db.prepare('INSERT INTO admin_sessions VALUES (?, ?)').run(tokenHash(token), now + sessionSeconds * 1000);
  return token;
}

export function endSession(token: string | undefined) {
  if (token) database().prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(tokenHash(token));
}
