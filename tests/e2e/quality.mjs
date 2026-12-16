import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { withTestSite } from './site.mjs';
import { launchBrowser, setUpAdmin, upload, publish, playTide, openGame, tide, metronome } from './game-flow.mjs';

const shot = async (page,name,target) => {
  const dir=process.env.AIGAMES_QA_SHOTS;
  if (!dir) return;
  await mkdir(dir,{recursive:true});
  await (target || page).screenshot({path:join(dir,name+'.png'), animations:'disabled'});
};

async function assets(url) {
  const response = await fetch(url,{headers:{'Accept-Encoding':'gzip'}});
  assert.equal(response.headers.get('content-encoding'),'gzip');
  assert.match(await response.text(),/html/i);
  const etag=response.headers.get('etag');
  assert.ok(etag);
  assert.equal((await fetch(url,{headers:{'If-None-Match':etag}})).status,304);
  const part=await fetch(url,{headers:{Range:'bytes=0-7'}});
  assert.equal(part.status,206);
  assert.equal(part.headers.has('content-encoding'),false);
  assert.equal((await part.arrayBuffer()).byteLength,8);
}

async function waitUntil(read) {
  for(let n=0;n<60;n++) {
    if (read()) return;
    await delay(100);
  }
  assert.fail('未等到预期状态 '+String(read));
}

test('移动端打开与快退、结算、核验、复核和后台体验数据', {timeout:260000},async t=>{
  const browser=await launchBrowser();
  try {
    await withTestSite(async ({site, gameOrigin, databaseFile, restart})=>{
      const admin=await browser.newPage({reducedMotion:'reduce',viewport:{width:1440,height:1000}});
      const player=await browser.newPage({reducedMotion:'reduce',viewport:{width:1480,height:960}});
      const mobile=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
      await mobile.addInitScript(()=>Object.defineProperty(document,'fullscreenEnabled',{value:false,configurable:true}));
      const errors=[];
      for(const page of [admin,player,mobile]) {
        page.setDefaultTimeout(15000);
        page.on('pageerror',e=>errors.push(String(e)));
      }
      await setUpAdmin(admin,site,randomUUID());
      for (const game of [tide,metronome]) {
        await upload(admin,site,game);
        await admin.locator('[data-launch]').click();
        await admin.locator('[data-player-state=ready],[data-player-state=playing]').waitFor();
        await publish(admin);
      }
      const query=(sql,...params)=>{
        const db=new DatabaseSync(databaseFile,{readOnly:true});
        try { return db.prepare(sql).get(...params); } finally { db.close(); }
      };
      const visit=slug=>query('SELECT p.* FROM play_visits p JOIN game_versions v ON p.version_id=v.id WHERE v.slug=? ORDER BY opened_at DESC LIMIT 1',slug);
      const catalog=await (await player.request.get(site+'/api/catalog')).json();
      const game=catalog.find(g=>g.slug===tide.slug);
      await assets(game.assetUrl);
      await openGame(mobile,site,tide);
      await mobile.locator('.related-games a[href="/games/metronome"]').first().waitFor();
      await mobile.locator('.related-games .random-game').tap();
      await mobile.waitForURL(site+'/games/metronome');
      assert.equal(query('SELECT count(*) n FROM play_visits').n,0);
      t.diagnostic('公开资源 gzip、条件请求、分段读取和相关推荐通过。管理预览和详情浏览未记为打开。');

      await mobile.route(gameOrigin+'/**',r=>r.abort(),{times:1});
      await mobile.locator('[data-launch]').tap();
      await mobile.locator('[data-retry]').waitFor({timeout:18000});
      await shot(mobile,'retry');
      await mobile.locator('[data-retry]').tap();
      await mobile.locator('[data-player-state=ready]').waitFor();
      await openGame(mobile,site,tide);
      await waitUntil(()=>visit(metronome.slug)?.closed===1 && visit(metronome.slug)?.state==='ready');
      assert.equal(query("SELECT count(*) n FROM play_visits WHERE state='failed'").n,1);
      assert.equal(visit(metronome.slug).starts,0);
      await mobile.locator('[data-fullscreen]').tap();
      await mobile.locator('[data-expanded]').waitFor();
      await mobile.locator('[data-player-state=playing]').waitFor();
      const frame=mobile.frames().find(f=>f.url().startsWith(gameOrigin));
      assert.ok(frame);
      await frame.locator('[data-cell="1"]').tap();
      await shot(mobile,'portrait');
      await mobile.setViewportSize({width:812,height:375});
      await frame.locator('[data-cell="2"]').tap();
      await shot(mobile,'landscape');
      await mobile.setViewportSize({width:375,height:812});
      assert.equal(frame.isDetached(),false);
      await mobile.locator('[data-exit-fullscreen]').tap();
      await mobile.locator('[data-expanded]').waitFor({state:'detached'});
      await mobile.evaluate(()=>{
        Object.defineProperty(document,'hidden',{value:true,configurable:true});
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await waitUntil(()=>visit(tide.slug)?.seq>=4);
      const before=visit(tide.slug);
      await delay(1400);
      await mobile.evaluate(()=>{
        Reflect.deleteProperty(document,'hidden');
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await waitUntil(()=>visit(tide.slug).seq>before.seq);
      assert.ok(visit(tide.slug).playing_ms-before.playing_ms<600);
      await mobile.goto(site);
      await waitUntil(()=>visit(tide.slug).closed);
      const fast=visit(tide.slug);
      assert.equal(fast.starts,1);
      assert.ok(fast.playing_ms>0 && fast.visible_ms<10000 && fast.finishes===0);
      t.diagnostic('断网超时、重试、未开局退出、触控横竖切换、全屏降级、暂停计时和开局快退通过。');

      const account=await playTide(player,site);
      const receipt=player.locator('.round-receipt');
      await receipt.filter({hasText:'初次留名'}).waitFor();
      assert.match(await receipt.innerText(),/首次上榜/);
      await shot(player,'receipt',player.locator('.rank-submit'));
      const post=(key,data)=>player.request.post(site+'/api/play/'+key,{data,headers:{Origin:site}});
      const {token}=await (await post('start',{version:game.rankedVersion})).json();
      assert.ok(token);
      for(let i=0;i<3;i++) {
        const mismatch=await post('submit',{...account.body,token,score:777});
        assert.equal(mismatch.status(),400);
        assert.match(await mismatch.text(),/不一致/);
      }
      const locked=await post('submit',{...account.body,token});
      assert.equal(locked.status(),409);
      assert.match(await locked.text(),/三次/);
      assert.equal((await post('submit',account.body)).status(),200);
      assert.equal(query('SELECT count(*) n FROM ranked_scores').n,1);
      assert.equal(query('SELECT count(*) n FROM play_visits').n,4);
      assert.equal(query('SELECT sum(finishes) n FROM play_visits').n,1);
      assert.equal((await player.request.post(site+'/admin/manage/review',{form:{},headers:{Origin:site}})).status(),403);
      assert.equal((await player.request.post(site+'/api/play/visit',{data:{},headers:{Origin:gameOrigin}})).status(),403);
      assert.equal((await post('visit',{})).status(),400);
      t.diagnostic('登录后提交，最佳成绩、首次上榜和成就展示通过。三次不符锁定同局，已入榜请求重试不重复计分。');

      await admin.goto(site+'/admin/dashboard');
      const insights=admin.locator('.insights');
      await insights.getByRole('button',{name:'快退率'}).click();
      await insights.getByText(tide.title,{exact:true}).waitFor();
      const col=await insights.getByRole('button',{name:'开局后快退'}).evaluate(el=>el.closest('th').cellIndex);
      assert.equal(await insights.locator('tbody tr').filter({hasText:tide.title}).locator('td').nth(col-1).innerText(),'1');
      assert.equal(await insights.locator('tbody tr').filter({hasText:metronome.title}).locator('td').nth(col-1).innerText(),'0');
      assert.match(await insights.locator('.audience').innerText(),/新注册\s*1\s*人，其中\s*1\s*人上榜/);
      await shot(admin,'insights',insights);
      await insights.getByRole('button',{name:'加载质量'}).click();
      assert.match(await insights.locator('tbody tr').filter({hasText:metronome.title}).innerText(),/50%/);
      await shot(admin,'loading',insights);
      const record=admin.locator('.review-record').first();
      await record.locator('summary').click();
      await record.locator('input[name=note]').fill('内测核验记录');
      await record.getByRole('button',{name:'标记已核对'}).click();
      await admin.getByText('已核对',{exact:true}).first().waitFor();
      assert.equal(query('SELECT note FROM rejection_reviews').note,'内测核验记录');
      await admin.setViewportSize({width:320,height:810});
      await admin.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth);
      await shot(admin,'insights-mobile',insights);
      await restart();
      assert.equal(query('SELECT count(*) n FROM play_visits').n,4);
      assert.equal(query('SELECT count(*) n FROM rejection_reviews').n,1);
      assert.equal(query('PRAGMA integrity_check').integrity_check,'ok');
      t.diagnostic('游戏维度排序、加载失败率、注册上榜统计、异常复核、窄屏和重启保存通过。');
      // The first account already holds seven steps. A second player improves from nine to a tie.
      const registered=await mobile.request.post(site+'/api/play/register',{
        headers:{Origin:site},data:{nickname:'横屏玩家',password:randomUUID()},
      });
      assert.equal(registered.status(),200);
      const shortest=[1,2,7,8,13,14,19];
      for (const [route,expected] of [[[1,0,...shortest],'第 2 名'],[shortest,'上升 1 名']]) {
        await openGame(mobile,site,tide);
        await mobile.locator('[data-fullscreen]').tap();
        const board=mobile.frameLocator('iframe');
        for (const cell of route) await board.locator('[data-cell="'+cell+'"]').tap();
        await mobile.locator('[data-view-result]').tap();
        await mobile.locator('[data-expanded]').waitFor({state:'detached'});
        await mobile.getByRole('button',{name:'提交成绩',exact:true}).tap();
        await mobile.locator('.round-receipt').filter({hasText:expected}).waitFor();
      }
      const result=mobile.locator('.round-receipt');
      assert.match(await result.innerText(),/第 1 名/);
      assert.match(await result.innerText(),/7 步/);
      assert.doesNotMatch(await result.innerText(),/初次留名/);
      await shot(mobile,'promotion',mobile.locator('.rank-submit'));
      assert.deepEqual(errors,[]);
      t.diagnostic('触屏从全屏结算，第二个账号从 9 步改进到 7 步，排名上升一位至并列第一，未重复解锁成就。');
    });
  } finally { await browser.close(); }
});
