import assert from 'node:assert/strict';
import { createHash, randomUUID, X509Certificate } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { get as http } from 'node:http';
import { get as https } from 'node:https';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { withComposeSite } from './compose-site.mjs';
import {
  launchBrowser, setUpAdmin, upload, publish, openGame, metronome, tide,
  playTide, verifyPlayerLogin, verifyAdminLogin,
} from './game-flow.mjs';

// Verify both names against this run's CA. Pin only these leaf keys in the disposable browser.
function request(url, ca) {
  return new Promise((resolve, reject) => {
    const get = ca ? https : http;
    const options = { ca, family: 4, agent: false, signal: AbortSignal.timeout(5000) };
    const req = get(url, options, response => {
      const cert = ca && response.socket.getPeerCertificate().raw;
      const key = cert && new X509Certificate(cert).publicKey.export({ type: 'spki', format: 'der' });
      const pin = key && createHash('sha256').update(key).digest('base64');
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('error', reject);
      response.on('end', () => resolve({
        status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks), pin,
      }));
    });
    req.on('error', reject);
  });
}

async function checkEndpoints({ site, gameOrigin, ca, httpPort }) {
  const keys = new Set();
  for (const [service, origin, path] of [['site', site, '/api/health'], ['assets', gameOrigin, '/healthz']]) {
    const redirected = await request(`http://${new URL(origin).hostname}:${httpPort}${path}`);
    assert.equal(redirected.status, 308);
    assert.equal(redirected.headers.location, origin + path);
    const response = await request(origin + path, ca);
    assert.equal(response.status, 200);
    assert.deepEqual(JSON.parse(response.body), { service, status: 'ok', database: 'ok' });
    assert.match(response.headers['cache-control'], /no-store/);
    keys.add(response.pin);
  }
  assert.equal((await request(gameOrigin + '/api/catalog', ca)).status, 404);
  assert.equal((await request(site, ca)).status, 200);
  return [...keys].join(',');
}

export async function waitForProxy(env) {
  // Container health does not guarantee both ports are already forwarded to the host.
  const deadline = Date.now() + 15_000;
  for (;;) {
    try { return await checkEndpoints(env); } catch (error) {
      const transient = ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ABORT_ERR'].includes(error.code)
        || [502, 503, 504].includes(error.actual);
      if (!transient || Date.now() >= deadline) throw error;
      await delay(500);
    }
  }
}

async function checkGames({ site, gameOrigin, ca }) {
  const catalog = await request(site + '/api/catalog', ca);
  assert.equal(catalog.status, 200);
  const games = JSON.parse(catalog.body);
  assert.deepEqual(games.map(game => game.slug).sort(), [metronome.slug, tide.slug]);
  const hashes = {};
  for (const game of games) {
    assert.equal(new URL(game.assetUrl).origin, gameOrigin);
    const asset = await request(game.assetUrl, ca);
    assert.equal(asset.status, 200);
    assert.ok(asset.headers['content-security-policy'].includes('frame-ancestors ' + site));
    assert.ok(asset.body.length);
    hashes[game.slug] = createHash('sha256').update(asset.body).digest('hex');
  }
  return { games, hashes };
}

async function post(player, action, body, address) {
  return player.evaluate(async ({ action, body, address }) => {
    const response = await fetch('/api/play/' + action, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': address },
      body: JSON.stringify(body),
    });
    return { status: response.status, retry: Number(response.headers.get('Retry-After')), data: await response.json() };
  }, { action, body, address });
}

async function checkLimits(player, account, version) {
  const start = await post(player, 'start', { version }, '192.0.2.10');
  assert.equal(start.status, 429);
  assert.ok(start.retry > 0);
  assert.equal((await post(player, 'submit', {}, '192.0.2.11')).status, 400);
  const blocked = await post(player, 'submit', {}, '192.0.2.12');
  assert.equal(blocked.status, 429);
  assert.ok(blocked.retry > 0);
  const retry = await post(player, 'submit', account.body, '192.0.2.13');
  assert.equal(retry.status, 200);
  assert.deepEqual(retry.data, account.result);
}

async function checkDashboard(admin, site) {
  await admin.goto(site + '/admin/dashboard');
  await admin.getByRole('heading', { name: '数据看板' }).waitFor();
  const metrics = await admin.locator('dl[aria-label="数据概览"] dd strong').allTextContents();
  assert.deepEqual(metrics, ['1', '1', '1', '2']);
  const row = admin.getByRole('table', { name: '分游戏统计' }).getByRole('row').filter({ hasText: tide.title });
  assert.deepEqual(await row.getByRole('cell').allTextContents(), ['1', '1', '1', '0']);
  await admin.getByText(/提交过于频繁/).waitFor();
  await admin.getByText(/凭证无效/).waitFor();
}

async function checkCommunity(admin, player, site) {
  for (const name of ['主站', '游戏资源']) {
    await admin.locator('.service-health').getByText(name + ' · 正常', { exact:true }).waitFor();
  }
  await admin.goto(site + '/admin/integration');
  const zip = admin.waitForEvent('download');
  await admin.getByRole('button', { name: '生成 ZIP' }).click();
  assert.equal((await zip).suggestedFilename(), 'youzuoji-starter.zip');
  const kit=admin.waitForEvent('download');
  await admin.getByRole('link',{name:'下载开发工具包'}).click();
  assert.equal((await kit).suggestedFilename(),'youzuoji-kit.zip');
  await admin.locator('a[href="/admin?sample=kit-path"]').click();
  await admin.locator('[name=slug][value=kit-path]').waitFor();
  assert.equal(await admin.locator('[name=board_mode]').inputValue(),'path');
  assert.equal(await admin.locator('[name=board_spec]').inputValue(),'S..#\n.#..\n...G');
  await admin.goto(site + '/admin/library');
  await admin.getByRole('article', { name: tide.title, exact: true }).waitFor();
  await player.getByRole('button',{name:'报错与建议',exact:true}).click();
  const dialog = player.getByRole('dialog',{name:'玩家反馈'});
  await dialog.getByRole('button',{name:'体验建议'}).click();
  await dialog.getByLabel('反馈内容').fill('内测中的潮汐信标');
  await dialog.getByRole('button',{name:'提交反馈'}).click();
  await dialog.getByText(/在个人中心可以/).waitFor();
  await admin.goto(site + '/admin/feedback');
  await admin.getByText('内测中的潮汐信标',{exact:true}).waitFor();
  await admin.locator('.feedback-item select').selectOption('resolved');
  await admin.locator('textarea[name=reply]').fill('HTTPS 内测已收到');
  await admin.getByRole('button',{name:'保存处理'}).click();
  await admin.locator('.state-tag').filter({ hasText: '已解决' }).waitFor();
  await player.goto(site + '/me');
  await player.getByText('HTTPS 内测已收到',{exact:true}).waitFor();
  await player.locator('.badge-panel').waitFor();
  console.log('✓ 监测面板、接入模板下载、游戏运营、玩家反馈回复和个人中心通过。');
}

function checkBackup(env) {
  env.backup();
  const files = readdirSync(env.backups).filter(name => /^arcade-manual-.*\.sqlite$/.test(name));
  assert.equal(files.length, 1);
  const db = new DatabaseSync(join(env.backups, files[0]), { readOnly: true });
  try {
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    assert.equal(db.prepare('PRAGMA foreign_key_check').get(), undefined);
    assert.equal(db.prepare('SELECT count(*) AS n FROM games').get().n, 2);
    assert.equal(db.prepare('SELECT count(*) AS n FROM players').get().n, 1);
    assert.equal(db.prepare('SELECT reply FROM game_feedback').get().reply, 'HTTPS 内测已收到');
    assert.deepEqual(db.prepare('SELECT score FROM ranked_scores').all().map(row => row.score), [7]);
    assert.deepEqual(db.prepare('SELECT action FROM moderation_log ORDER BY id').all().map(row=>row.action),
      ['withdraw','restore']);
    assert.equal(db.prepare('SELECT count(*) AS n FROM valid_scores').get().n,1);
    assert.equal(db.prepare('SELECT sum(plays) AS n FROM game_play_hours').get().n, 1);
    assert.equal(db.prepare('SELECT sum(occurrences) AS n FROM score_rejections').get().n, 2);
  } finally {
    db.close();
  }
}

async function verify(env) {
  const { site, gameOrigin } = env;
  const pins = await waitForProxy(env);
  console.log('✓ 两个 HTTPS 地址、证书、重定向、主站与资源服务健康检查通过。');
  const browser = await launchBrowser(['--no-proxy-server', '--ignore-certificate-errors-spki-list=' + pins]);
  const page = async () => {
    const tab = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
    tab.setDefaultTimeout(15_000);
    return tab;
  };
  try {
    const adminPassword = randomUUID();
    const admin = await page();
    await setUpAdmin(admin, site, adminPassword);
    for (const game of [metronome, tide]) {
      await upload(admin, site, game);
      await publish(admin);
    }
    const initial = await checkGames(env);
    const player = await page();
    await openGame(player, site, metronome);
    await player.locator('[data-launch]').click();
    await player.frameLocator('iframe').getByRole('button', { name: '开始挑战' }).waitFor();
    assert.equal(new URL(await player.locator('iframe').getAttribute('src')).origin, gameOrigin);
    console.log('✓ 管理员上传并发布 HTML 和 ZIP，独立地址能加载游戏及包内脚本。');

    const account = await playTide(player, site);
    const cookie = (await player.context().cookies(site)).find(c => c.name === 'youxia_player');
    assert.ok(cookie?.secure && cookie.httpOnly);
    await checkLimits(player, account, initial.games.find(game => game.slug === tide.slug).rankedVersion);
    await checkDashboard(admin, site);
    await checkCommunity(admin, player, site);
    await player.goto(site+'/account');
    await player.locator('input[name=avatar]').setInputFiles('youcuo-web/public/art/bend-courier.png');
    await player.locator('[name=bio]').fill('跨容器验收');
    await player.locator('[name=visible]').check();
    await player.getByRole('button',{name:'保存资料'}).click();
    const publicLink=player.getByRole('link',{name:/查看主页/});
    await publicLink.waitFor();
    const home=await publicLink.getAttribute('href');
    await player.locator('.code-panel [name=current]').fill(account.password);
    await player.getByRole('button',{name:'生成恢复码'}).click();
    await player.getByLabel('一次性恢复码').waitFor();
    await player.getByRole('button',{name:'我已保存'}).click();
    const scoreUrl=site+'/admin/leaderboards?period=history';
    await admin.goto(scoreUrl);
    const row=admin.locator('.score-entry');
    for (const [action,confirm,result] of [['撤销成绩','确认撤销','已撤销'],['恢复成绩','确认恢复','有效']]) {
      await row.locator('summary').filter({hasText:action}).click();
      await row.locator('[name=reason]').fill('HTTPS 内测验证');
      await row.getByRole('button',{name:confirm}).click();
      await row.locator('.rating-status').filter({hasText:result}).waitFor();
      // Read through the same browser with this site's pinned HTTPS certificate and player session.
      const board=await player.evaluate(async slug=>{
        const response=await fetch('/api/play/board?game='+slug);
        if(!response.ok) throw new Error('读取排行榜失败 '+response.status);
        return response.json();
      },tide.slug);
      assert.equal(board.overall.best?.score,result==='有效'?7:undefined);
    }
    checkBackup(env);
    console.log('✓ 游客完成 7 步挑战，注册上榜、限流、重试、异常统计和卷外 SQLite 备份通过。');

    for (const action of ['restart', 'recreate']) {
      env[action]();
      assert.equal(await waitForProxy(env), pins);
      assert.deepEqual(await checkGames(env), initial);
      const viewer = await page();
      await viewer.goto(site+home);
      await viewer.getByText('跨容器验收',{exact:true}).waitFor();
      await viewer.locator('.player-avatar img').waitFor();
      await viewer.locator('.public-awards span').filter({hasText:'初次留名'}).waitFor();
      await verifyPlayerLogin(viewer, site, account);
      await viewer.goto(site+'/account');
      await viewer.getByText(/上次生成于/).waitFor();
      assert.ok(await viewer.locator('.device-row').count()>=2);
      await viewer.goto(site + '/me');
      await viewer.getByText('HTTPS 内测已收到',{exact:true}).waitFor();
      const manager = await page();
      await verifyAdminLogin(manager, site, adminPassword);
      await checkDashboard(manager, site);
      await manager.goto(site+'/admin/logs');
      await manager.locator('.audit-row').filter({hasText:'恢复成绩'}).waitFor();
      assert.equal(await manager.locator('.audit-row').count(),2);
      await manager.goto(site+'/admin/reports');
      await manager.getByText('暂时没有待处理的举报。').waitFor();
      console.log(`✓ ${action === 'restart' ? '重启应用和代理' : '重建应用容器'}后，原卷、游戏包、账号、榜单和看板数据一致。`);
    }
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) try {
  await withComposeSite(verify);
  console.log('Docker 内测验收通过。');
} catch (error) {
  console.error('Docker 内测验收失败。', error);
  process.exitCode = 1;
}
