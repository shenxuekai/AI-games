import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const digest = (await derive(password, salt, 64) as Buffer).toString('hex');
  return { salt, digest };
}

export async function matchesPassword(password: string, account: { salt: string; digest: string }) {
  const digest = await derive(password, account.salt, 64) as Buffer;
  const expected = Buffer.from(account.digest, 'hex');
  return expected.length === digest.length && timingSafeEqual(digest, expected);
}

export function tokenHash(token: string) {
  return createHash('sha256').update(token).digest('hex');
}
