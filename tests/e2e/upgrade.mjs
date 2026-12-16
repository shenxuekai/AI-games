import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { docker, publishedPort } from './compose-site.mjs';
import { launchBrowser } from './game-flow.mjs';
import { waitForProxy } from './beta.mjs';

const [backup, previous, candidate] = process.argv.slice(2);
if (!backup || !previous || !candidate || previous === candidate)
  throw new Error('请提供升级前的 SQLite 备份路径、旧镜像和候选镜像。');
const source = resolve(backup);
const original = new DatabaseSync(source, { readOnly: true });
const before = original.prepare('SELECT count(*) n FROM games WHERE current_version IS NOT NULL').get().n;
const total = original.prepare('SELECT count(*) n FROM games').get().n;
const hasCollection = !!original.prepare("SELECT 1 FROM games WHERE slug='lantern-lane'").get();
assert.equal(original.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
assert.ok(before > 0);
original.close();
for (const image of [previous, candidate]) docker(['image','inspect',image,'--format','{{.Id}}']);
const project = 'youzuoji-rollback-' + randomUUID().slice(0, 10);
const port = await publishedPort(), httpPort = await publishedPort(port);
const storage = realpathSync('.aigames');
const workspace = realpathSync(mkdtempSync(join(storage, 'upgrade-test-')));
const backups = join(workspace,'backups');
mkdirSync(backups);
const file = 'arcade-upgrade-input.sqlite';
copyFileSync(source,join(backups,file));
if (process.platform !== 'win32' && process.getuid() !== 1000) {
  chmodSync(backups,0o777);
  chmodSync(join(backups,file),0o644);
}
const overlay = join(workspace,'image.yaml');
writeFileSync(overlay, 'services:\n  app:\n    image: ${VERIFY_IMAGE}\n    pull_policy: never\n');
const env = {
  ...process.env, VERIFY_IMAGE: previous, BETA_BIND_IP: '127.0.0.1', BETA_SITE_HOST: 'localhost',
  MAIL_ENABLED:'false', MAIL_REGISTRATION_VERIFICATION_REQUIRED:'false', MAIL_SMTP_CONFIG_FILE:'./.env.example',
  BETA_GAME_HOST: '127.0.0.1', BETA_TLS_ISSUER: 'internal', BETA_BACKUP_DIR: backups,
  BETA_HTTPS_PORT: String(port), BETA_HTTP_PORT: String(httpPort), ALERT_WEBHOOK_URL: '',
  MONITOR_INTERVAL: '2', MONITOR_FAILURES: '2',
};
const base = ['compose','--project-name',project,'--env-file','.env.beta.example','-f','compose.yaml','-f',overlay];
const compose = (...args) => docker([...base,...args],env,120000);
const run = (...args) => compose('run','--rm','--no-deps','app','node', ...args);
const restore = () => run('scripts/backup.mjs','restore',file);
const start = () => compose('up','--no-build','-d','--wait','--wait-timeout','75');
const app = () => {
  const id = compose('ps','-q','app');
  const data = JSON.parse(docker(['inspect',id]))[0];
  assert.equal(data.Config.Labels['com.docker.compose.project'],project);
  assert.equal(data.Mounts.find(m=>m.Destination==='/var/lib/youzuoji').Name,project+'_arcade-data');
  assert.equal(data.Image,docker(['image','inspect',env.VERIFY_IMAGE,'--format','{{.Id}}']));
  return id;
};
const sql = query => JSON.parse(compose('exec','-T','app','node','--input-type=module','-e',
  "import { DatabaseSync } from 'node:sqlite'; const db = new DatabaseSync('/var/lib/youzuoji/arcade.sqlite',{readOnly:true}); console.log(JSON.stringify(db.prepare(" +
  JSON.stringify(query) + ").all())); db.close();"));
const stats = () => sql(`SELECT (SELECT count(*) FROM games) games, (SELECT count(*) FROM game_versions) versions,
  (SELECT count(*) FROM players) players, (SELECT count(*) FROM ranked_scores) scores,
  (SELECT count(*) FROM daily_completions) completions, (SELECT count(*) FROM game_feedback) feedback`)[0];

async function monitor(event) {
  const until = Date.now()+26000;
  while (Date.now() < until) {
    const records = compose('exec','-T','monitor','node','-e',
      "const fs=require('fs');const f='/home/node/incidents.jsonl'; if(fs.existsSync(f))console.log(fs.readFileSync(f,'utf8'))");
    const rows = records.trim().split('\n').filter(Boolean).map(line=>JSON.parse(line));
    if (['site','assets'].every(s => rows.some(r=>r.service === s && r.event===event))) return;
    await delay(1100);
  }
  throw new Error('未观察到预期监测事件 ' + event);
}

async function compareRollback() {
  const note = compose('exec','-T','app','node','scripts/backup.mjs','create');
  const snapshot = note.match(/arcade-manual-[\w.-]+\.sqlite/)?.[0];
  assert.ok(snapshot);
  const db = new DatabaseSync(join(backups,snapshot),{readOnly:true});
  try {
    db.prepare('ATTACH DATABASE ? AS old').run(source);
    db.exec('PRAGMA query_only=ON');
    for (const {name} of db.prepare("SELECT name FROM old.sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'").all()) {
      assert.match(name,/^[a-z_]+$/);
      for (const [a,b] of [['main','old'],['old','main']]) {
        assert.equal(db.prepare(`SELECT count(*) n FROM (SELECT * FROM ${a}.${name} EXCEPT SELECT * FROM ${b}.${name})`).get().n,0,name);
      }
    }
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  } finally { db.close(); }
}

console.log('隔离升级和回滚演练',project);
let browser;
try {
  restore();
  start();
  const oldId = app();
  const site = 'https://localhost:' + port, gameOrigin='https://127.0.0.1:' + port;
  const ca = compose('exec','-T','proxy','cat','/data/caddy/pki/authorities/local/root.crt');
  const endpoints = { site, gameOrigin, ca, httpPort };
  const pins = await waitForProxy(endpoints);
  browser = await launchBrowser(['--no-proxy-server','--ignore-certificate-errors-spki-list='+pins]);
  const page = await browser.newPage({ reducedMotion:'reduce' });
  page.setDefaultTimeout(15000);
  const catalog = async () => {
    await page.goto(site);
    return page.evaluate(async () => (await fetch('/api/catalog')).json());
  };
  const old = await catalog();
  assert.ok(old.length && old.length <= before);
  console.log('旧版载入备份，公开游戏',old.length);
  compose('stop','app');
  await monitor('outage');
  env.VERIFY_IMAGE = candidate;
  if (!hasCollection) run('scripts/install-collection.mjs');
  start();
  assert.notEqual(app(),oldId);
  assert.equal(await waitForProxy(endpoints),pins);
  await monitor('recovery');
  console.log('检测到双服务中断及恢复事件，升级完成。');
  const next = await catalog();
  for (const g of old) assert.deepEqual(next.find(n=>n.slug===g.slug),g);
  assert.ok(next.length>=20);
  assert.equal(sql('SELECT count(*) AS n FROM valid_scores')[0].n,
    sql('SELECT count(*) AS n FROM ranked_scores s LEFT JOIN score_decisions d ON d.round_hash=s.round_hash WHERE coalesce(d.withdrawn,0)=0')[0].n);
  const viewer = await browser.newPage({ reducedMotion:'reduce', viewport:{width:375,height:812} });
  viewer.setDefaultTimeout(12000);
  const errors=[];
  viewer.on('pageerror',error=>errors.push(error.message));
  for (const game of next) {
    assert.ok(game.rankedVersion, game.slug);
    await viewer.goto(site+'/games/'+game.slug);
    await viewer.locator('[data-launch]').click();
    await viewer.locator('[data-player-state=ready], [data-player-state=playing]').waitFor().catch(async error=>{
      const state=await viewer.locator('[data-player]').getAttribute('data-player-state');
      throw new Error('游戏就绪检查失败 '+game.slug+' · '+(state || '未启动')+' · '+errors.join(', '),{cause:error});
    });
    assert.equal(new URL(await viewer.locator('iframe').getAttribute('src')).origin,gameOrigin);
    assert.ok(await viewer.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),game.slug);
    if (!old.some(g=>g.slug===game.slug)) {
      const startButton = viewer.frameLocator('iframe').locator('#play');
      assert.ok(await startButton.evaluate(button=>{
        const rect=button.getBoundingClientRect();
        return rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight;
      }), '新作开始按钮溢出 '+game.slug);
    }
  }
  assert.deepEqual(errors,[]);
  await viewer.close();
  console.log('移动端逐个打开并收到独立资源地址的就绪信号，游戏数',next.length);
  const target=next.find(g=>g.slug==='lantern-lane');
  await page.goto(site+'/games/'+target.slug);
  await page.locator('[data-launch]').click();
  const frame = page.frameLocator('iframe');
  await page.locator('[data-player-state=ready]').waitFor();
  await frame.locator('#play').click();
  await page.locator('[data-player-state=playing]').waitFor();
  assert.equal(new URL(await page.locator('iframe').getAttribute('src')).origin,gameOrigin);
  for (const op of [1,4,8,0,3,7,10,0,2,5,8,11,14]) await frame.locator('[data-op="'+op+'"]').click();
  await page.getByRole('button',{name:'登录后提交'}).click();
  const dialog=page.getByRole('dialog',{name:'玩家登录'});
  await dialog.getByRole('button',{name:'注册',exact:true}).click();
  await page.locator('dialog[open] input[name=nickname]').fill('验证'+randomUUID().slice(0,8));
  await page.locator('dialog[open] input[name=password]').fill(randomUUID());
  await page.getByRole('button',{name:'注册并登录'}).click();
  await page.getByRole('button',{name:'提交成绩',exact:true}).click();
  await page.getByText(/我的最佳 13 次 · 第 \d+ 名/).waitFor();
  await page.getByRole('button',{name:'收藏 灯花长街'}).click();
  await page.getByRole('button',{name:'取消收藏 灯花长街'}).waitFor();
  const rating=page.locator('#ratings');
  await rating.getByRole('button',{name:'点赞游戏'}).click();
  await rating.getByRole('button',{name:'取消点赞'}).waitFor();
  await rating.getByRole('radio',{name:'5 星'}).check();
  await rating.getByLabel('游戏短评').fill('隔离环境验证短评');
  await rating.getByRole('button',{name:'发布评价'}).click();
  await rating.getByRole('button',{name:'修改评价'}).waitFor();
  await page.locator('[data-player-state=finished]').waitFor();
  await page.getByRole('button',{name:'报错与建议'}).click();
  await page.getByLabel('反馈内容').fill('升级验收临时反馈');
  await page.getByRole('button',{name:'提交反馈'}).click();
  await page.getByText(/已收到反馈/).waitFor();
  const after = stats();
  assert.equal(after.games,total+(hasCollection ? 0 : 12));
  const newId = app();
  compose('up','--no-build','--force-recreate','--no-deps','-d','--wait','app');
  assert.notEqual(app(),newId);
  assert.deepEqual(stats(),after);
  await waitForProxy(endpoints);
  await page.goto(site+'/me');
  await page.getByText('升级验收临时反馈').waitFor();
  await page.getByRole('button',{name:'取消收藏 灯花长街'}).waitFor();
  await page.locator('.my-ratings a').filter({hasText:'灯花长街'}).click();
  await rating.getByRole('button',{name:'取消点赞'}).waitFor();
  await rating.getByRole('button',{name:'修改评价'}).waitFor();
  await rating.locator('.public-reviews').getByText('隔离环境验证短评').waitFor();
  await page.goto(site+'/messages');
  await page.locator('.feed-row[data-kind=rank]').filter({hasText:'灯花长街'}).waitFor();
  await page.locator('.feed-row[data-kind=achievement]').filter({hasText:'初次留名'}).waitFor();
  await page.getByRole('button',{name:'全部已读'}).click();
  await page.locator('.inbox-toolbar strong').filter({hasText:/^0 条未读/}).waitFor();
  await page.goto(site+'/games?sort=personal');
  await page.locator('.personal-hint').filter({hasText:'优先推荐'}).waitFor();
  await page.locator('.pick-grid-item').first().waitFor();
  assert.equal(await page.locator('.pick-grid-item').count(),next.length);
  await page.goto(site);
  const picks=page.locator('.pick-row strong');
  await picks.first().waitFor();
  const first=await picks.allInnerTexts();
  assert.equal(first.length,4);
  await page.getByRole('button',{name:'换一组'}).click();
  assert.notDeepEqual(await picks.allInnerTexts(),first);
  assert.ok(compose('logs','--no-color','app').includes('"route":"site"'));
  console.log('HTTPS 跨地址实玩、登录上榜、收藏、点赞、评价、反馈、容器替换、消息与推荐换组通过。');
  compose('stop','app');
  env.VERIFY_IMAGE = previous;
  restore();
  start();
  app();
  // The proxy probe and catalog() visit the home page, which creates today's challenge.
  // Verify every restored row before that first write, even when using an older backup.
  await compareRollback();
  await waitForProxy(endpoints);
  assert.deepEqual(await catalog(),old);
  console.log('旧镜像和旧数据均已恢复。所有原表双向差集为空，外键和完整性检查通过。');
} catch (error) {
  try { console.error(compose('ps','-a')); console.error(compose('logs','--tail','6','monitor')); } catch { /* original failure */ }
  throw error;
} finally {
  await browser?.close();
  compose('down','--volumes','--timeout','10');
  assert.equal(dirname(workspace),storage);
  assert.equal(realpathSync(workspace),workspace);
  rmSync(workspace,{recursive:true,maxRetries:3});
}
