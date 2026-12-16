import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { withTestSite } from './site.mjs';
import { launchBrowser,setUpAdmin,upload,publish,tide,metronome } from './game-flow.mjs';

const button=(page,name)=>page.getByRole('button',{name,exact:true});
async function layout(page,name) {
  await page.evaluate(()=>document.fonts.ready);
  const size=await page.evaluate(()=>[document.documentElement.scrollWidth,window.innerWidth]);
  assert.ok(size[0]<=page.viewportSize().width+1,name+' 溢出 '+size);
  const dir=process.env.AIGAMES_QA_SHOTS;
  if (dir) {
    await mkdir(dir,{recursive:true});
    await page.screenshot({path:join(dir,name+'.png'),animations:'disabled'});
  }
}
async function swipe(page,up) {
  const el=page.locator('.swipe-lane');
  await el.scrollIntoViewIfNeeded();
  const {x,y,width,height}=await el.boundingBox();
  const cdp=await page.context().newCDPSession(page);
  const touch=(type,dy)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:x+width/2,y:y+height/2+dy}]});
  await touch('touchStart',0);
  for (let i=1;i<=5;i++) {
    await delay(18);
    await touch('touchMove',i*(up?-14:14));
  }
  await touch('touchEnd',0);
  await cdp.detach();
  // Let Chromium finish dispatching the touch sequence before tapping the new view.
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
}

test('专题编排、周赛、移动连玩、弱网重试与登录提交',{timeout:280000},async t=>{
  const browser=await launchBrowser();
  try {
    await withTestSite(async ({site,gameOrigin,restart})=>{
      const admin=await browser.newPage({reducedMotion:'reduce'});
      const phone=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
      const errors=[];
      for(const page of [admin,phone]) {
        page.setDefaultTimeout(12000);
        page.on('pageerror',e=>errors.push(String(e)));
      }
      await setUpAdmin(admin,site,randomUUID());
      const weekly=async page=>(await (await page.request.get(site+'/api/play/weekly')).json()).event;
      assert.equal(await weekly(phone),null);
      for (const game of [tide,metronome]) {
        await upload(admin,site,game);
        await publish(admin);
        assert.equal((await weekly(phone)).slug,tide.slug);
      }
      await admin.goto(site+'/admin/collections');
      const save=async name=>{
        await Promise.all([admin.waitForNavigation(),button(admin,name).click()]);
        assert.match(await admin.locator('.tool-notice').innerText(),/已保存/);
      };
      const schedule=admin.locator('select[name=slug]');
      await schedule.selectOption(tide.slug);
      await save('保存赛程');
      assert.equal(await schedule.inputValue(),tide.slug);
      const first=admin.locator('.shelf-manage').first();
      await first.locator('summary').click();
      await first.locator('[name=title]').fill('午间两局');
      await first.locator('[name=description]').fill('先看潮汐，再跟着节拍走。');
      await first.locator('[name=position]').selectOption('1');
      await button(first,metronome.title).click();
      await button(first,tide.title).click();
      await button(first,'上移'+tide.title).click();
      await first.locator('[name=visible]').check();
      await layout(admin,'editor');
      await save('创建栏目');
      await restart();
      await phone.goto(site+'/collections');
      const topic=phone.locator('.curated-tile').first();
      assert.match(await topic.innerText(),/午间两局/);
      const path=await topic.getAttribute('href');
      await layout(phone,'collections');
      await topic.tap();
      await phone.locator('.curated-heading').waitFor();
      assert.deepEqual(await phone.locator('.game-card h3').allTextContents(),[tide.title,metronome.title]);
      t.diagnostic('编排顺序和赛程已保存，重启后公开栏目按顺序展示。');
      await phone.route(gameOrigin+'/**',async r=>{await delay(4700);await r.continue().catch(()=>{});},{times:1});
      await phone.locator('.curated-heading .button').tap();
      await phone.locator('[data-slow]').waitFor();
      await layout(phone,'slow');
      await phone.locator('[data-reconnect]').tap();
      await phone.locator('[data-player-state=playing]').waitFor();
      const frame=phone.frames().find(f=>f.url().startsWith(gameOrigin));
      assert.ok(frame);
      await layout(phone,'queue');
      await frame.locator('[data-cell="1"]').tap();
      await phone.setViewportSize({width:844,height:390});
      await frame.locator('[data-cell="2"]').tap();
      await phone.setViewportSize({width:390,height:844});
      for(const n of [7,8,13,14,19]) await frame.locator('[data-cell="'+n+'"]').tap();
      await button(phone,'登录后提交').waitFor();
      await button(phone,'再玩一局').waitFor();
      await button(phone,'收藏 '+tide.title).tap();
      await button(phone,'取消收藏 '+tide.title).waitFor();
      await swipe(phone,true);
      await phone.locator('[data-game=metronome][data-player-state=ready]').waitFor();
      assert.equal(await phone.locator('iframe').count(),1);
      assert.ok(frame.isDetached());
      await swipe(phone,false);
      await button(phone,'登录后提交').waitFor();
      assert.equal(await phone.locator('iframe').count(),0);
      await phone.locator('.rank-submit').waitFor();
      await phone.waitForFunction(()=>document.querySelector('.rank-submit').getBoundingClientRect().bottom <= innerHeight);
      // Chromium consumes taps immediately after a simulated fling. Pause as a player reading the result would.
      await delay(400);
      await button(phone,'登录后提交').tap();
      await phone.locator('.player-auth[open]').waitFor();
      assert.deepEqual(errors,[]);
      const dialog=phone.getByRole('dialog');
      await button(dialog,'注册').tap();
      await dialog.getByLabel('昵称',{exact:true}).fill('周赛玩家');
      await dialog.getByLabel('口令',{exact:true}).fill(randomUUID());
      await button(dialog,'注册并登录').tap();
      await button(phone,'提交成绩').tap();
      await phone.locator('.round-receipt').waitFor();
      assert.equal((await weekly(phone)).mine.score,7);
      assert.equal((await weekly(admin)).mine,null);
      await phone.goto(site+'/weekly');
      await phone.locator('.weekly-mine').filter({hasText:'第 1 名'}).waitFor();
      assert.equal(await phone.locator('.weekly-board li').count(),1);
      await layout(phone,'weekly');
      t.diagnostic('慢加载重试、横竖屏、真实触摸上下切换、收藏、恢复待提交成绩和注册参赛通过。');
      await phone.goto(site+'/');
      await phone.locator('.hero-actions .random-game').tap();
      await phone.waitForURL(/\/shuffle\?play=1/);
      const skipped=new URL(phone.url()).searchParams.get('skip');
      await phone.locator('[data-player-state=ready],[data-player-state=playing]').waitFor();
      assert.notEqual(await phone.locator('[data-game]').first().getAttribute('data-game'),skipped);
      await phone.goto(site+'/shuffle?skip=tide-beacon&play=1');
      await phone.locator('[data-game=metronome][data-player-state=ready]').waitFor();
      await button(phone,'下一款').tap();
      await phone.locator('[data-game=tide-beacon][data-player-state=playing]').waitFor();
      await phone.keyboard.press('ArrowDown');
      await phone.locator('[data-game=metronome][data-player-state=ready]').waitFor();
      await phone.goto(site+'/games/tide-beacon');
      await phone.context().setOffline(true);
      await phone.locator('[data-launch]').tap();
      await phone.locator('[data-issue]').filter({hasText:'网络已断开'}).waitFor();
      await phone.context().setOffline(false);
      await phone.locator('[data-issue]').filter({hasText:'网络已恢复'}).waitFor();
      await phone.locator('[data-retry]').tap();
      await phone.locator('[data-player-state=playing]').waitFor();
      for(const n of [1,2,7,8,13,14,19]) await phone.frameLocator('iframe').locator('[data-cell="'+n+'"]').tap();
      await phone.locator('[data-play-again]').tap();
      await phone.locator('[data-player-state=playing]').waitFor();
      assert.equal(await phone.locator('[data-current]').textContent(),'—');
      await phone.goto(site+'/new');
      assert.equal(await phone.locator('.arrival strong').first().textContent(),metronome.title);
      await layout(phone,'new');
      await phone.setViewportSize({width:320,height:710});
      for(const path of ['/','/games','/popular','/collections','/weekly']) {
        await phone.goto(site+path);
        await layout(phone,'small-'+(path.slice(1)||'home'));
      }
      await admin.goto(site+'/admin/collections');
      assert.equal(await schedule.inputValue(),tide.slug);
      const edited=admin.locator('.shelf-manage').filter({hasText:'午间两局'});
      await edited.locator('summary').click();
      await edited.locator('[name=visible]').uncheck();
      await save('保存编排');
      assert.equal((await phone.request.get(site+path)).status(),404);
      assert.equal((await phone.request.get(site+'/shuffle?list='+path.split('/').at(-1))).status(),404);
      await phone.goto(site+'/collections');
      assert.doesNotMatch(await phone.locator('main').innerText(),/午间两局/);
      assert.deepEqual(errors,[]);
    });
  } finally { await browser.close(); }
});
