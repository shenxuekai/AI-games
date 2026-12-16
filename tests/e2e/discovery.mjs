import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { launchBrowser, setUpAdmin, publish } from './game-flow.mjs';
import { withTestSite } from './site.mjs';
import { games } from '../../examples/collection/games.mjs';
import { honey } from '../../examples/collection/rules.mjs';

const shotDir = process.env.AIGAMES_QA_SHOTS;
async function shot(page, name, fullPage = false) {
  if (!shotDir) return;
  await mkdir(shotDir, { recursive: true });
  await page.screenshot({ path: join(shotDir, name + '.png'), fullPage });
}

async function play(page, site, game) {
  const {slug} = game;
  await page.goto(site + '/games/' + slug);
  await page.locator('[data-launch]').click();
  const frame = page.frameLocator('iframe');
  const op = i => frame.locator('[data-op="' + i + '"]').click();
  await page.locator('[data-player-state=ready]').waitFor();
  await frame.locator('#play').click();
  await page.locator('[data-player-state=playing]').waitFor();
  if (shotDir && slug !== 'echo-isles') await page.locator('iframe').screenshot({ path: join(shotDir, slug + '.png') });
  if (slug === 'lantern-lane') {
    for (const p of [1,4,8,0,3,7,10,0,2,5,8,11,14]) await op(p);
  } else if (slug === 'ice-post') {
    for (const p of [1,2,1,0,1,0,3,3,2,1,0]) await op(p);
  } else if (slug === 'prism-dock') {
    for (const p of [3,4,5,8,9,14,10,13]) { await op(Math.floor(p / 5)); await op(p % 5); }
  } else if (slug === 'orchard-pairs') {
    const seen = new Map();
    for (let i=0; i<12; i+=2) {
      await op(i);
      const a = await frame.locator('[data-op="' + i + '"]').textContent();
      await op(i+1);
      const b = await frame.locator('[data-op="' + (i+1) + '"]').textContent();
      if (a !== b) {
        for (const [f,n] of [[a,i],[b,i+1]]) seen.set(f,[...(seen.get(f) || []),n]);
        await frame.locator('[data-op="' + i + '"]').filter({hasText:'？'}).waitFor();
      }
    }
    for (const [x,y] of seen.values()) { await op(x); await op(y); }
  } else if (slug === 'moon-math') {
    for (let i=0; i<8; i++) {
      const [,sign,,,target] = (await frame.locator('.equation').innerText()).split(' ');
      const nums = (await frame.locator('#scene button').allTextContents()).map(Number);
      const answer = nums.flatMap((x,a) => nums.map((y,b) => [a,b, sign === '+' ? x+y : sign === '−' ? x-y : x*y]))
        .find(([a,b,n]) => a !== b && n === Number(target));
      assert.ok(answer);
      await op(answer[0]); await op(answer[1]);
    }
  } else if (slug === 'paper-bridge') {
    for (let i=0; i<10; i++) await op(2);
  } else if (slug === 'honey-hive') {
    for (let i=0; i<18; i++) {
      if (await frame.locator('#intro').isVisible()) break;
      const cells = await frame.locator('.honey > *').allTextContents();
      const colors = cells.map(x => ['◆','▲','●','✿'].indexOf(x));
      const first = colors.findIndex((_,p) => honey(colors,p).length > 1);
      if (first < 0) break;
      await op(first);
    }
  } else if (slug === 'echo-isles') {
    const notes = [];
    for (let i=0; i<3; i++) {
      const flash = frame.locator('.echo .flash');
      notes.push(Number(await flash.getAttribute('data-op', {timeout:3000})));
      await flash.waitFor({state:'detached'});
    }
    const prompt = frame.locator('#note').filter({ hasText: '轮到你了' });
    await prompt.waitFor();
    if (shotDir) await page.locator('iframe').screenshot({ path: join(shotDir, slug + '.png') });
    for (const note of notes) await op(note);
    await prompt.waitFor();
    await op((notes[0] + 1) % 4);
  } else if (slug === 'comet-stop') {
    for (let i=0; i<6; i++) {
      await frame.locator('#note').filter({ hasText: '光环中心' }).waitFor();
      await page.waitForTimeout(330);
      await op(0);
    }
  } else if (slug === 'reef-rescue') {
    for (let i=0; i<4; i++) {
      await frame.locator('#note').filter({ hasText: '点击小海豚' }).waitFor();
      await frame.getByRole('button', { name: '🐬' }).click();
    }
  } else if (slug === 'pollen-wind') {
    await op(0); await page.waitForTimeout(200); await op(1);
  } else if (slug === 'sail-code') {
    for (let i=0; i<30; i++) {
      const command = await frame.locator('.signal').textContent();
      await op(Number(command.includes('逆风') !== command.includes('→')));
      await page.waitForTimeout(110);
    }
  }
  const submit = page.getByRole('button', { name: '提交成绩', exact: true });
  await submit.waitFor({ timeout: 28000 });
  const result = page.waitForResponse(site + '/api/play/submit');
  await submit.click();
  const response = await result;
  assert.equal(response.status(), 200, slug);
  const score = (await response.json()).score;
  assert.equal(await page.locator('[data-current]').innerText(), score + ' ' + game.unit);
  await page.locator('.leaderboard-best').filter({ hasText: '第 1 名' }).waitFor();
  return score;
}

test('真实游玩、热门榜、最近记录、每日挑战、成就和十二款新作上榜', { timeout: 300000 }, async t => {
  const browser = await launchBrowser();
  try {
    await withTestSite(async ({ site, restart }) => {
      const admin = await browser.newPage({ reducedMotion: 'reduce' });
      await setUpAdmin(admin,site,randomUUID());
      const player = await browser.newPage({ reducedMotion:'reduce', viewport:{width:1366,height:900} });
      player.setDefaultTimeout(11000);
      const errors = [];
      player.on('pageerror', e => errors.push(e.message));
      const get = async action => (await player.request.get(site + '/api/play/' + action)).json();
      const post = (action, data) => player.request.post(site + '/api/play/' + action, { headers:{Origin:site}, data });
      const empty = await get('discovery');
      assert.equal(empty.slug, null);
      assert.deepEqual(empty.popular, []);
      await admin.goto(site + '/admin');
      await admin.locator('.collection-samples summary').click();
      await admin.getByRole('link',{name:'填入《灯花长街》资料'}).click();
      await admin.locator('input[name=slug][value=lantern-lane]').waitFor();
      await admin.locator('input[type=file]').setInputFiles('examples/collection/lantern-lane.zip');
      await admin.getByRole('button',{name:'上传并预览'}).click();
      await admin.locator('[data-launch]').click();
      await admin.frameLocator('iframe').locator('#play').waitFor();
      await publish(admin);
      const before = await get('discovery');
      assert.deepEqual(before.popular, []);
      assert.equal(before.slug, games[0].slug);
      await restart({}, ({ project, env }) => {
        for (const count of [11,0]) {
          const note = execFileSync(process.execPath,['scripts/install-collection.mjs'],{ cwd:project, env, windowsHide:true, encoding:'utf8' });
          assert.ok(note.includes('新增作品 ' + count + ' '),note);
        }
      });
      const list = await (await player.request.get(site + '/api/catalog')).json();
      assert.equal(list.length,12);
      assert.ok(list.every(g => g.rankedVersion));
      assert.equal((await get('discovery')).slug, before.slug);
      await player.goto(site);
      await player.getByRole('link',{ name:'开始今日挑战' }).click();
      let release;
      const stalled = new Promise(resolve => { release = resolve; });
      await player.route('**/play.mjs', async route => { await stalled; await route.continue(); }, {times:1});
      await player.locator('[data-launch]').click();
      try {
        await player.frameLocator('iframe').locator('#play').waitFor({state:'attached'});
        assert.equal(await player.locator('iframe').evaluate(f=>f.inert),true);
      } finally { release(); }
      await player.locator('[data-player-state=ready]').waitFor();
      assert.equal(await player.locator('iframe').evaluate(f=>f.inert),false);
      await player.waitForFunction(() => !!localStorage.getItem('youzuoji:recent'));
      await player.goto(site);
      await player.locator('.recent-list a').first().waitFor();
      assert.equal((await get('discovery')).popular.length,0);
      const password = randomUUID();
      assert.equal((await post('register',{nickname:'新作测试',password})).status(),200);
      const { token } = await (await post('start',{ version: list.find(g=>g.slug===before.slug).rankedVersion })).json();
      assert.equal((await post('submit',{token, proof:{seed:3,actions:[[5,1]]}})).status(),400);
      assert.equal((await get('discovery')).completed,false);
      await shot(player,'guest');
      for (const game of games) {
        const score = await play(player,site,game);
        if (game.slug === 'echo-isles') assert.equal(score,3);
        t.diagnostic(game.title + ' · ' + score + game.unit);
      }
      const state = await get('discovery');
      assert.equal(state.completed,true);
      assert.equal(state.popular.length,12);
      assert.equal(state.popular[0].plays,2);
      assert.equal(state.popular[0].slug,before.slug);
      assert.equal(state.popular.at(-1).position,2);
      assert.equal(state.recent[0],games.at(-1).slug);
      assert.equal(state.recent.length,8);
      const profile = await get('profile');
      assert.deepEqual(profile.milestones,{plays:13,games:12,scores:12,boards:12,days:1});
      assert.equal(profile.ranks.length,12);
      assert.equal((await get('profile?page=2')).history.items.length,2);
      for (const [url,selector] of [['/','.daily-quest'],['/popular','.popularity'],['/me','.badge-panel']]) {
        await player.goto(site+url);
        await player.locator(selector).waitFor();
        if (url === '/') await player.getByText('已完成 · 再玩一局').waitFor();
        if (url === '/me') {
          assert.equal(await player.locator('.badge-grid [data-earned=true]').count(),5);
          assert.equal(await player.locator('.rank-tile').count(),4);
          await player.getByRole('button',{name:'查看全部 12 款排名'}).click();
          assert.equal(await player.locator('.rank-tile').count(),12);
          await player.getByRole('button',{name:'收起排名'}).click();
        }
        for (const width of [1366,800,320]) {
          await player.setViewportSize({width,height:900});
          await player.waitForFunction(n => innerWidth === n && document.fonts.status === 'loaded',width);
          await player.evaluate(() => new Promise(resolve => requestAnimationFrame(()=>requestAnimationFrame(resolve))));
          assert.ok(await player.evaluate(() => document.documentElement.scrollWidth <= innerWidth),url);
          if (url === '/') await player.locator('.daily-quest').evaluate(el=>el.scrollIntoView({block:'center'}));
          else await player.evaluate(() => scrollTo({top:0,behavior:'instant'}));
          if (url === '/me' && width >= 760) {
            const clipped = await player.locator('.recent-list strong').evaluateAll(nodes=>nodes.filter(n=>n.scrollWidth>n.clientWidth).length);
            assert.equal(clipped,0);
          }
          await shot(player, (url.slice(1) || 'home') + '-' + width);
        }
      }
      await restart();
      assert.equal((await get('discovery')).completed,true);
      assert.deepEqual((await get('profile')).milestones,profile.milestones);
      await admin.goto(site + '/admin/library');
      const card = admin.getByRole('article',{name:games[0].title,exact:true});
      await card.getByRole('button',{name:'下架'}).click();
      await card.getByRole('button',{name:'重新上架'}).waitFor();
      const changed = await get('discovery');
      assert.ok(changed.slug && changed.slug !== before.slug);
      assert.equal(changed.completed,true);
      assert.equal(changed.popular.length,11);
      assert.ok(changed.popular.every(g => g.slug !== before.slug));
      await card.getByRole('button',{name:'重新上架'}).click();
      await admin.getByText('上架状态已更新。',{exact:true}).waitFor();
      assert.equal((await get('discovery')).slug,changed.slug);
      assert.deepEqual(errors,[]);
    });
  } finally { await browser.close(); }
});
