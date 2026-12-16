import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';

async function limited(response, seconds) {
  assert.equal(response.status(), 429, response.url());
  const retry = Number(response.headers()['retry-after']);
  assert.ok(Number.isInteger(retry) && retry > 0 && retry <= seconds);
  assert.ok((await response.text()).includes(`${retry} 秒后`));
}

export async function checkRateLimits({ site, databaseFile, restart, page, nickname, password, body }) {
  const guest = await page.context().browser().newPage({ reducedMotion: 'reduce' });
  const db = new DatabaseSync(databaseFile);
  const headers = { Origin: site };
  const post = (action, data, client = page, extra = {}) => client.request.post(`${site}/api/play/${action}`, {
    headers: { ...headers, ...extra }, data,
  });
  const adminLogin = () => page.request.post(`${site}/admin/actions/login`, {
    headers, form: { password: randomUUID() }, maxRedirects: 0,
  });
  const count = (action) => db.prepare('SELECT count(*) AS n FROM rate_limit_events WHERE action = ?').get(action).n;
  const rejected = (reason) => db.prepare(
    'SELECT coalesce(sum(occurrences), 0) AS n FROM score_rejections WHERE reason = ?',
  ).get(reason).n;
  const expire = (action) => db.prepare('UPDATE rate_limit_events SET expires_at = 0 WHERE action = ?').run(action);
  const forwarded = (last) => ({ 'X-Forwarded-For': `192.0.2.${last}` });
  try {
    const { version } = db.prepare("SELECT current_version AS version FROM games WHERE slug = 'tide-beacon'").get();
    assert.equal(count('login'), 0);
    assert.equal(count('adminLogin'), 0);
    assert.equal(db.prepare('SELECT count(*) AS n FROM score_rejections').get().n, 0);
    assert.equal((await post('submit', body, guest)).status(), 401);

    // The eleventh simultaneous verification cannot slip through while scrypt is pending.
    const attempts = await Promise.all(Array.from({ length: 11 }, (_, i) =>
      post('login', { nickname, password: randomUUID() }, guest, forwarded(i + 1))));
    assert.equal(attempts.filter(r => r.status() === 401).length, 10);
    await limited(attempts.find(r => r.status() === 429), 600);
    for (let i = 0; i < 5; i++) assert.equal((await adminLogin()).status(), 303);
    await limited(await adminLogin(), 900);
    assert.equal(count('adminLogin'), 5);
    expire('login');
    assert.equal((await post('login', { nickname, password })).status(), 200);
    assert.equal(count('login'), 0);

    expire('register');
    expire('submit');
    expire('start');
    const start = () => post('start', { version });
    const opening = page.waitForResponse(`${site}/api/play/start`);
    await page.locator('[data-launch]').click();
    const ticket = await (await opening).json();
    for (const cell of body.proof) await page.frameLocator('iframe').locator(`[data-cell="${cell}"]`).click();
    const valid = { ...body, token: ticket.token };
    assert.equal((await post('submit', { ...valid, proof: [] })).status(), 400);
    assert.equal(rejected('invalid_proof'), 1);
    assert.equal(db.prepare('SELECT game_slug FROM score_rejections').get().game_slug, 'tide-beacon');
    assert.equal((await post('submit', { token: 'x'.repeat(43) })).status(), 404);
    assert.equal(rejected('unknown_round'), 1);
    const oversized = await post('submit', { proof: 'x'.repeat(25 * 1024) });
    assert.equal(oversized.status(), 413, await oversized.text());
    assert.equal(rejected('invalid_body'), 1);
    const older = await (await start()).json();
    db.prepare('UPDATE ranked_rounds SET expires_at = 0 WHERE token_hash = ?')
      .run(createHash('sha256').update(older.token).digest('hex'));
    assert.equal((await post('submit', { ...body, token: older.token })).status(), 409);
    assert.equal(rejected('expired'), 1);

    for (let i = 4; i < 20; i++) assert.equal((await post('submit', {})).status(), 400);
    assert.equal(rejected('invalid_token'), 16);
    const submit = page.getByRole('button', { name: '提交成绩', exact: true });
    const blocked = page.waitForResponse(`${site}/api/play/submit`);
    await submit.click();
    await limited(await blocked, 60);
    await page.getByText(/提交成绩过于频繁/).waitFor();
    assert.equal(rejected('rate_limited'), 1);
    assert.deepEqual(await (await post('submit', body)).json(), { score: 7 });
    assert.equal(count('submit'), 20);
    assert.equal(rejected('rate_limited'), 1);

    // A guest can finish a local round even when the IP has no ranked starts left.
    for (let i = 2; i < 60; i++) assert.equal((await start()).status(), 200);
    await limited(await post('start', { version }, guest, forwarded(99)), 60);
    await guest.goto(`${site}/games/tide-beacon`);
    await guest.locator('[data-launch]').click();
    await guest.getByText(/本局仍可试玩/).waitFor();
    const frame = guest.frameLocator('iframe');
    for (const cell of body.proof) await frame.locator(`[data-cell="${cell}"]`).click();
    await frame.locator('[data-result]').filter({ hasText: '7 步' }).waitFor();
    assert.equal(await guest.getByRole('button', { name: '登录后提交' }).count(), 0);
    assert.equal((await guest.request.get(`${site}/api/play/board?game=tide-beacon`)).status(), 200);

    assert.equal((await post('register', { nickname: '另一位玩家', password: randomUUID() }, guest)).status(), 200);
    assert.equal((await post('submit', valid, guest)).status(), 404);
    assert.equal(rejected('wrong_player'), 1);
    for (let i = 1; i < 10; i++) assert.equal((await post('register', {}, guest)).status(), 400);
    await limited(await post('register', {}, guest), 3600);
    expire('submit');
    await page.reload();
    await submit.click();
    await page.getByText(/成绩已提交 · 7 步/).waitFor();
    const retries = await Promise.all([post('submit', valid), post('submit', valid)]);
    for (const response of retries) assert.deepEqual(await response.json(), { score: 7 });
    assert.equal(count('submit'), 1);

    // Simulate the single proxy hop and change a limit without rebuilding the app.
    await restart({ AIGAMES_TRUST_PROXY: '1', AIGAMES_RATE_START: '1/3' });
    await limited(await adminLogin(), 900);
    const proxyStart = (ip) => post('start', { version }, guest, forwarded(ip));
    assert.equal((await proxyStart(1)).status(), 200);
    await limited(await proxyStart(1), 3);
    assert.equal((await proxyStart(2)).status(), 200);
    await delay(3100);
    assert.equal((await proxyStart(1)).status(), 200);
    assert.equal(rejected('rate_limited'), 1);
  } finally {
    db.close();
    await guest.close();
  }
}
