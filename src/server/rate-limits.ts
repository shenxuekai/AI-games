import { isIP } from 'node:net';
import { tokenHash } from './auth-crypto';
import { database } from './database.mjs';
import { FormError } from './forms';

const rules = {
  save: ['AIGAMES_RATE_SAVE', 240, 60, '同步过于频繁，进度已暂存在本机'],
  report: ['AIGAMES_RATE_REPORT', 8, 600, '举报提交过于频繁'],
  recovery: ['AIGAMES_RATE_RECOVERY', 8, 600, '找回口令尝试过于频繁'],
  account: ['AIGAMES_RATE_ACCOUNT', 24, 600, '账号修改过于频繁'],
  ratings: ['AIGAMES_RATE_RATINGS', 30, 60, '点赞或评价操作过于频繁'],
  visit: ['AIGAMES_RATE_VISIT', 900, 60, '游玩统计请求过于频繁'],
  feedback: ['AIGAMES_RATE_FEEDBACK', 5, 600, '反馈提交过于频繁'],
  register: ['AIGAMES_RATE_REGISTER', 10, 3600, '注册过于频繁'],
  login: ['AIGAMES_RATE_LOGIN', 10, 600, '登录失败次数过多'],
  adminLogin: ['AIGAMES_RATE_ADMIN_LOGIN', 5, 900, '管理员登录失败次数过多'],
  start: ['AIGAMES_RATE_START', 60, 60, '开局过于频繁，本局仍可试玩，但无法上榜'],
  submit: ['AIGAMES_RATE_SUBMIT', 20, 60, '提交成绩过于频繁'],
} as const;
type Action = keyof typeof rules;

export class RateLimitError extends FormError {
  constructor(action: Action, readonly retryAfter: number) {
    const retry = action === 'start' ? '重新开局参与排行' : '重试';
    super(`${rules[action][3]}，请在 ${retryAfter} 秒后${retry}。`, 429);
  }
}

export function clientAddress(request: Request) {
  // Either our Node hook or the single trusted Caddy hop supplies this value.
  const ip = request.headers.get('x-forwarded-for') ?? '';
  return isIP(ip) ? ip.replace(/^::ffff:(?=\d+\.)/i, '') : 'unknown';
}

function rule(action: Action) {
  const [name, count, seconds] = rules[action];
  const configured = /^([1-9]\d{0,8})\/([1-9]\d{0,8})$/.exec(process.env[name] ?? '');
  return configured ? { count: Number(configured[1]), seconds: Number(configured[2]) } : { count, seconds };
}

// One conditional write reserves a slot even if multiple requests reach the password check together.
export function reserveSlot(action: Action, subject: string) {
  const { count, seconds } = rule(action);
  const hash = tokenHash(subject);
  const now = Date.now();
  const db = database();
  db.prepare('DELETE FROM rate_limit_events WHERE expires_at <= ?').run(now);
  const window = `
    SELECT expires_at FROM rate_limit_events
    WHERE action = ? AND subject_hash = ? AND expires_at > ?
    ORDER BY expires_at DESC LIMIT 1 OFFSET ?
  `;
  const result = db.prepare(`
    INSERT INTO rate_limit_events (action, subject_hash, expires_at)
    SELECT ?, ?, ? WHERE NOT EXISTS (${window})
  `).run(action, hash, now + seconds * 1000, action, hash, now, count - 1);
  if (result.changes) return result.lastInsertRowid;
  const blocked = db.prepare(window).get(action, hash, now, count - 1);
  const wait = blocked ? Math.ceil((Number(blocked.expires_at) - now) / 1000) : 1;
  return new RateLimitError(action, wait);
}

export function takeSlot(action: Action, subject: string) {
  const slot = reserveSlot(action, subject);
  if (slot instanceof RateLimitError) throw slot;
  return slot;
}

export async function limitedLogin(action: 'login' | 'adminLogin', ip: string, verify: () => Promise<boolean>) {
  const slot = takeSlot(action, ip);
  let failed = false;
  try {
    failed = !await verify();
    return !failed;
  } finally {
    // Keep only wrong passwords. Never hold a SQLite transaction across scrypt.
    if (!failed) database().prepare('DELETE FROM rate_limit_events WHERE id = ?').run(slot);
  }
}
