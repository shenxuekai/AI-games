import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { mkdir, readFile } from 'node:fs/promises';
import { withTestSite } from './site.mjs';
import { launchBrowser, setUpAdmin, upload, publish, playTide, tide } from './game-flow.mjs';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const text = (page, name) => page.getByText(name, { exact: true });
const link = (page, name) => page.getByRole('link', { name, exact: true });
const screenshotDir = process.env.AIGAMES_QA_SHOTS;
const pageOverflows = [];

async function layouts(page, name) {
  const size = page.viewportSize();
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForFunction(expected => innerWidth === expected && document.fonts.status === 'loaded', width);
    // Let Chrome apply media queries and a complete layout after the viewport change.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const info = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      overflow: [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1)
        .map(e => [e.tagName, e.getAttribute('class'), e.clientWidth]).slice(0, 12),
    }));
    if (info.width > width) pageOverflows.push({ name, width, info });
    if (screenshotDir) {
      await mkdir(screenshotDir, { recursive: true });
      await page.screenshot({ path: join(screenshotDir, name + '-' + width + '.png'), fullPage: true });
    }
  }
  await page.setViewportSize(size);
}

async function finishTemplate(page) {
  await page.locator('[data-launch]').click();
  const game = page.frameLocator('iframe');
  await button(game, '开始挑战').click();
  for (let n = 1; n <= 6; n++) await button(game, String(n)).click();
  await page.locator('[data-current]').filter({ hasText: '6 分' }).waitFor();
}

async function template(admin, site, ext) {
  await admin.goto(site + '/admin/integration');
  await admin.locator('input[name=title]').fill('星序花园 ' + ext);
  if (ext === 'html') await layouts(admin, 'integration');
  const wait = admin.waitForEvent('download');
  await button(admin, '生成 ' + ext.toUpperCase()).click();
  const download = await wait;
  assert.equal(download.suggestedFilename(), 'youzuoji-starter.' + ext);
  const buffer = await readFile(await download.path());
  await admin.goto(site + '/admin?sample=star-garden');
  await admin.locator('input[name=title]').fill('星序花园 ' + ext);
  await admin.locator('input[name=slug]').fill('star-' + ext);
  assert.equal(await admin.locator('input[name=score_unit]').inputValue(), '分');
  assert.equal(await admin.locator('select[name=score_order]').inputValue(), 'desc');
  await admin.locator('input[type=file]').setInputFiles({
    name: download.suggestedFilename(), mimeType: ext === 'zip' ? 'application/zip' : 'text/html', buffer,
  });
  await button(admin, '上传并预览').click();
  await finishTemplate(admin);
  await admin.getByText(/通信检查通过/).waitFor();
  assert.equal(await admin.locator('.protocol-check li[data-pass=true]').count(), 4);
  if (ext === 'zip') await layouts(admin, 'preview');
  await publish(admin);
}

async function send(page, name, content, tracked) {
  await button(page, '报错与建议').click();
  const dialog = page.getByRole('dialog', { name: '玩家反馈' });
  await button(dialog, name).click();
  await dialog.getByLabel('反馈内容').fill(content);
  await button(dialog, '提交反馈').click();
  await dialog.getByText(tracked ? /在个人中心可以/ : /感谢你的反馈/).waitFor();
  await button(dialog, '返回游戏').click();
}

async function edit(admin, site) {
  const url = site + '/admin/library/tide-beacon';
  await admin.goto(url);
  const cover = admin.locator('input[name=cover]');
  await cover.setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not an image') });
  await button(admin, '保存资料').click();
  await admin.getByRole('alert').filter({ hasText: '无法读取封面' }).waitFor();
  await admin.locator('input[name=title]').fill('潮汐信标新版');
  await admin.locator('select[name=category]').selectOption('休闲');
  await admin.locator('textarea[name=description]').fill('新简介');
  await admin.locator('textarea[name=instructions]').fill('七步连通灯塔');
  await cover.setInputFiles('youcuo-web/public/art/firefly.png');
  await button(admin, '保存资料').click();
  await text(admin, '游戏资料已保存。').waitFor();
  await layouts(admin, 'editor');
  const first = await admin.locator('.ops-thumb').getAttribute('style');
  await cover.setInputFiles('youcuo-web/public/art/cloud-stack.png');
  await button(admin, '保存资料').click();
  await admin.waitForFunction(prev => document.querySelector('.ops-thumb')?.getAttribute('style') !== prev, first);
  const game = (await (await admin.request.get(site + '/api/catalog')).json()).find(g => g.slug === tide.slug);
  assert.equal(game.category, '休闲');
  assert.equal(game.description, '新简介');
  assert.equal(game.instructions, '七步连通灯塔');
  const image = await admin.request.get(site + game.coverUrl);
  assert.equal(image.headers()['content-type'], 'image/webp');
  assert.equal((await image.body()).toString('ascii', 8, 12), 'WEBP');
  return game;
}

test('接入协议、玩家反馈、个人中心与游戏运营共用真实的上传、登录和榜单', { timeout: 240_000 }, async t => {
  const browser = await launchBrowser();
  const errors = [];
  try {
    await withTestSite(async ({ site, restart }) => {
      const [admin, player, other] = await Promise.all([0, 1, 2].map(() => browser.newPage({ reducedMotion: 'reduce' })));
      for (const page of [admin, player, other]) {
        page.setDefaultTimeout(10_000);
        page.on('pageerror', e => errors.push(e.message));
        page.on('response', r => { if (r.status() >= 500) errors.push(r.status() + ' ' + r.url()); });
      }
      const api = (path, data) => player.request.post(site + path, { headers: { Origin: site }, data });
      const get = async (path, page = player) => (await page.request.get(site + path)).json();
      const profile = () => get('/api/play/profile');
      const catalog = () => get('/api/catalog');
      const library = site + '/admin/library';
      const row = title => admin.getByRole('article', { name: title, exact: true });
      await setUpAdmin(admin, site, randomUUID());
      await layouts(admin, 'admin');
      assert.equal((await player.request.get(site + '/admin/integration/template')).status(), 403);
      assert.equal((await player.request.get(site + '/api/play/profile')).status(), 401);
      assert.equal((await api('/admin/manage/visibility', {})).status(), 403);
      assert.equal((await api('/api/play/favorites', { add: [] })).status(), 401);
      assert.equal((await admin.request.post(site + '/admin/manage/featured', { headers: { Origin: 'https://other.invalid' } })).status(), 403);
      for (const ext of ['html', 'zip']) await template(admin, site, ext);
      await upload(admin, site, tide);
      await publish(admin);
      const zip = (await catalog()).find(g => g.slug === 'star-zip');
      assert.equal(zip.rankedVersion, null);
      await player.goto(site + '/games/star-zip');
      await layouts(player, 'game');
      await button(player, '收藏 星序花园 zip').click();
      await button(player, '取消收藏 星序花园 zip').click();
      await button(player, '收藏 星序花园 zip').waitFor();
      await finishTemplate(player);
      await send(player, '游戏报错', '结算界面文字换行', false);
      assert.equal(await player.locator('iframe').count(), 1);
      assert.equal(await player.locator('[data-best]').innerText(), '6 分');
      assert.equal((await api('/api/play/start', { version: zip.versionId })).status(), 409);
      assert.equal((await player.request.get(site + '/admin/feedback', { maxRedirects: 0 })).status(), 307);
      assert.equal((await api('/api/play/feedback', { kind: 'bug', version: zip.versionId, content: '   ' })).status(), 400);
      t.diagnostic('HTML 和 ZIP 模板均可下载、上传、结算，游客能在游戏内报错，模板只提供本机成绩。');

      await player.goto(site + '/games');
      await button(player, '收藏 潮汐信标').click();
      await button(player, '取消收藏 潮汐信标').waitFor();
      const user = await playTide(player, site);
      await send(player, '体验建议', '希望能看到最少步数提示', true);
      await player.goto(site + '/me');
      await text(player, '第 1 名').waitFor();
      await button(player, '取消收藏 潮汐信标').waitFor();
      assert.equal(await player.evaluate(() => localStorage.getItem('youcuo:favorites')), null);
      assert.equal((await profile()).history.total, 1);
      assert.equal((await profile()).feedback.total, 1);
      await other.goto(site + '/me');
      await other.getByRole('heading', { name: '玩家登录' }).waitFor();
      await layouts(other, 'login');
      await other.getByLabel('昵称', { exact: true }).fill(user.nickname);
      await other.getByLabel('口令', { exact: true }).fill(user.password);
      await button(other.locator('form.admin-form'), '登录').click();
      await button(other, '取消收藏 潮汐信标').click();
      await other.getByText('点击书签', { exact: false }).waitFor();
      assert.equal((await get('/api/play/favorites')).games.length, 0);
      await player.goto(site + '/games');
      await button(player, '收藏 潮汐信标').click();
      await button(player, '取消收藏 潮汐信标').waitFor();
      await button(other, '退出登录').click();
      await other.getByRole('heading', { name: '玩家登录' }).waitFor();
      assert.equal((await get('/api/play/favorites', other)).games.length, 0);
      await button(other, '注册').click();
      await other.getByLabel('昵称', { exact: true }).fill('独立账号');
      await other.getByLabel('口令', { exact: true }).fill(randomUUID());
      await button(other, '注册并登录').click();
      await other.getByText('通过榜单核验的成绩会显示在这里。').waitFor();
      assert.equal((await get('/api/play/profile', other)).feedback.total, 0);
      assert.equal((await get('/api/play/favorites', other)).games.length, 0);
      t.diagnostic('游客收藏随榜单登录合并，跨浏览器登录和取消收藏生效，第二个账号无权读取首个账号的成绩、反馈和收藏。');

      await admin.goto(site + '/admin/feedback');
      await text(admin, '结算界面文字换行').waitFor();
      await layouts(admin, 'inbox');
      await admin.locator('select[name=kind]').selectOption('suggestion');
      await button(admin, '筛选').click();
      await admin.waitForURL(/kind=suggestion/);
      assert.equal(await admin.locator('.feedback-item').count(), 1);
      await admin.locator('.feedback-item select').selectOption('working');
      await button(admin, '保存处理').click();
      await text(admin, '处理记录已保存。').waitFor();
      assert.equal((await profile()).feedback.items[0].status, 'working');
      await admin.locator('.feedback-item select').selectOption('resolved');
      await admin.locator('textarea[name=reply]').fill('已补充通关提示');
      await button(admin, '保存处理').click();
      await admin.locator('.state-tag').filter({ hasText: '已解决' }).waitFor();
      await player.goto(site + '/me');
      await text(player, '已补充通关提示').waitFor();
      await layouts(player, 'profile');
      const feedback = { kind: 'bug', version: zip.versionId, content: '   ' };
      for (let i = 0; i < 2; i++) assert.equal((await api('/api/play/feedback', feedback)).status(), 400);
      const blocked = await api('/api/play/feedback', feedback);
      assert.equal(blocked.status(), 429);
      assert.ok(Number(blocked.headers()['retry-after']) > 0);
      t.diagnostic('后台按类型筛选并处理反馈，玩家收到处理状态和回复。');

      const game = await edit(admin, site);
      const ticket = await (await api('/api/play/start', { version: game.versionId })).json();
      assert.ok(ticket.token);
      await admin.goto(library);
      const sel = admin.locator('select[name=featured]');
      await sel.nth(0).selectOption('star-zip');
      await sel.nth(1).selectOption(tide.slug);
      await button(admin, '保存推荐').click();
      await text(admin, '首页推荐已更新。').waitFor();
      await sel.nth(1).selectOption('star-zip');
      await button(admin, '保存推荐').click();
      await text(admin, '同一款游戏只能推荐一次。').waitFor();
      await player.goto(site);
      assert.deepEqual(await player.locator('.world-choices button').allTextContents(), ['星序花园 zip', '潮汐信标新版', '星序花园 html']);
      await admin.goto(library);
      await layouts(admin, 'library');
      await admin.getByRole('searchbox', { name: '搜索游戏资料' }).fill('星序');
      await admin.locator('select[name=sort]').selectOption('oldest');
      await button(admin, '筛选').click();
      await admin.waitForURL(/sort=oldest/);
      assert.deepEqual(await admin.locator('.ops-name h3').allTextContents(), ['星序花园 html', '星序花园 zip']);
      await button(row('星序花园 zip'), '下架').click();
      await button(row('星序花园 zip'), '重新上架').waitFor();
      for (const path of ['index.html', 'game.js']) {
        assert.equal((await player.request.get(new URL(path, zip.assetUrl).href)).status(), 404);
      }
      await link(row('星序花园 zip'), '预览').click();
      await finishTemplate(admin);
      t.diagnostic('资料和封面可替换，排序、筛选、推荐生效。下架阻止入口和 ZIP 资源请求，管理员可以预览。');

      await admin.goto(library);
      await button(row(game.title), '下架').click();
      await button(row(game.title), '重新上架').waitFor();
      assert.equal((await catalog()).some(g => g.slug === tide.slug), false);
      assert.equal((await api('/api/play/start', { version: game.versionId })).status(), 409);
      assert.equal((await api('/api/play/submit', { token: ticket.token, proof: user.body.proof })).status(), 409);
      assert.equal((await player.request.get(site + '/api/play/board?game=' + tide.slug)).status(), 404);
      assert.equal((await profile()).history.items[0].score, 7);
      assert.equal((await profile()).history.items[0].hidden, 1);
      assert.equal((await profile()).ranks.length, 0);
      assert.equal((await get('/api/play/favorites')).games.length, 0);
      await restart();
      assert.equal((await catalog()).some(g => g.slug === tide.slug), false);
      await admin.goto(library + '?state=offline');
      assert.equal(await admin.locator('.ops-row').count(), 2);
      await button(row(game.title), '重新上架').click();
      await text(admin, '上架状态已更新。').waitFor();
      const after = await profile();
      assert.equal(after.history.total, 1);
      assert.equal(after.ranks[0].overall.score, 7);
      assert.equal(after.feedback.items[0].reply, '已补充通关提示');
      assert.equal((await get('/api/play/favorites')).games[0].title, game.title);
      assert.equal((await catalog()).find(g => g.slug === tide.slug).coverUrl, game.coverUrl);
      await admin.goto(library + '/' + tide.slug);
      await admin.getByLabel('恢复默认封面').check();
      await button(admin, '保存资料').click();
      await text(admin, '游戏资料已保存。').waitFor();
      assert.equal((await catalog()).find(g => g.slug === tide.slug).coverUrl, null);
      t.diagnostic('重启后状态完整，重新上架恢复原有排名、历史成绩、封面、收藏与回复。');
      assert.deepEqual(errors, []);
      assert.deepEqual(pageOverflows, []);
    });
  } finally { await browser.close(); }
});
