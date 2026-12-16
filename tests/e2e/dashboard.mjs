import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

async function overview(page) {
  await page.getByRole('heading', { name: '数据看板', exact: true }).waitFor();
  return (await page.locator('dl[aria-label="数据概览"] dd strong').allTextContents())
    .map(value => Number(value.replaceAll(',', '')));
}

export async function checkLocalGame({ site, admin, player }) {
  await admin.getByRole('link', { name: '数据看板' }).click();
  assert.deepEqual(await overview(admin), [0, 0, 0, 0]);
  await admin.getByText('这段时间没有异常提交').waitFor();
  const unavailable = await player.request.get(`${site}/admin/dashboard`, { maxRedirects: 0 });
  assert.equal(unavailable.status(), 307);
  assert.match(unavailable.headers().location, /\/admin\/login\?next=dashboard/);

  // This public game has no message protocol and never receives a ranked ticket.
  await admin.goto(`${site}/admin?sample=1`);
  await admin.locator('input[name=title]').fill('普通试玩');
  await admin.locator('input[name=slug]').fill('local-test');
  await admin.locator('input[type=file]').setInputFiles({
    name: 'local.html', mimeType: 'text/html', buffer: Buffer.from('<!doctype html><button>Play</button>'),
  });
  await admin.getByRole('button', { name: '上传并预览' }).click();
  await admin.locator('[data-launch]').click();
  await admin.frameLocator('iframe').getByText('Play').waitFor();
  const launch = () => player.request.post(`${site}/api/play/launch`, {
    headers: { Origin: site }, data: { slug: 'local-test' },
  });
  assert.equal((await launch()).status(), 409);
  await admin.getByRole('button', { name: '确认发布' }).click();
  await admin.getByRole('link', { name: '查看已发布游戏' }).waitFor();
  await player.goto(`${site}/games/local-test`);
  await admin.goto(`${site}/admin/dashboard`);
  assert.deepEqual(await overview(admin), [0, 0, 0, 0]);
  for (const selector of ['[data-launch]', '[data-restart]']) {
    const request = player.waitForResponse(`${site}/api/play/launch`);
    await player.locator(selector).click();
    assert.equal((await request).status(), 200);
  }
  await admin.reload();
  assert.deepEqual(await overview(admin), [2, 0, 0, 0]);
}

export async function checkDashboard({ site, databaseFile, admin, player, adminPassword }) {
  // The returning admin has a session across app restarts, while the player cookie gives no access.
  await player.goto(`${site}/admin/dashboard`);
  await player.getByRole('heading', { name: '管理员登录', exact: true }).waitFor();
  await admin.goto(`${site}/admin/dashboard`);
  const db = new DatabaseSync(databaseFile);
  try {
    const plays = db.prepare('SELECT sum(plays) AS n FROM game_play_hours').get().n;
    const errors = db.prepare('SELECT sum(occurrences) AS n FROM score_rejections').get().n;
    // Both accounts started rounds (the second via the proxy), only the first scored.
    assert.deepEqual(await overview(admin), [plays, 2, 4, errors]);
    assert.equal(errors, 22);
    // Let the test administrator sign in again after the deliberate rate-limit checks.
    db.prepare("UPDATE rate_limit_events SET expires_at = 0 WHERE action = 'adminLogin'").run();
  } finally {
    db.close();
  }
  const table = admin.getByRole('table', { name: '分游戏统计' });
  const local = table.getByRole('row').filter({ hasText: '普通试玩' });
  assert.deepEqual(await local.getByRole('cell').allTextContents(), ['2', '0', '0', '0']);
  await table.getByRole('button', { name: '按成功入榜排序' }).click();
  assert.match(await table.locator('tbody tr').first().innerText(), /潮汐信标/);
  await admin.getByRole('link', { name: '下一页', exact: true }).click();
  await admin.getByRole('link', { name: '上一页', exact: true }).waitFor();
  await admin.getByRole('link', { name: '近 30 天' }).click();
  await admin.waitForURL(/days=30$/);
  const trend = admin.getByRole('region', { name: '数据趋势' });
  await trend.getByLabel('趋势指标').selectOption('rejections');
  assert.equal(await trend.getByRole('button').count(), 30);
  await admin.getByRole('link', { name: '今日', exact: true }).click();
  await admin.waitForURL(/days=1$/);
  await admin.setViewportSize({ width: 320, height: 800 });
  await admin.waitForFunction(() => innerWidth === 320 && document.fonts.status === 'loaded');
  const width = await admin.evaluate(() => ({
    screen: innerWidth, content: document.documentElement.scrollWidth,
    overflow: Array.from(document.querySelectorAll('body *')).filter(el => el.getBoundingClientRect().right > innerWidth)
      .map(el => [el.tagName, el.getAttribute('class'), Math.round(el.getBoundingClientRect().right)]).slice(0, 12),
  }));
  assert.ok(width.content <= width.screen, JSON.stringify(width));
  const tableSize = await table.evaluate(el => [el.parentElement.scrollWidth, el.parentElement.clientWidth]);
  assert.equal(tableSize[0], tableSize[1]);
  await player.getByLabel('管理员口令').fill(adminPassword);
  await player.getByRole('button', { name: '登录', exact: true }).click();
  await player.waitForURL(`${site}/admin/dashboard`);
  await overview(player);
}
