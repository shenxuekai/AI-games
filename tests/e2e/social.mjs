import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { withTestSite } from './site.mjs';
import { launchBrowser, setUpAdmin, upload, publish, playTide, openGame, tide, metronome } from './game-flow.mjs';

const shortest=[1,2,7,8,13,14,19];
const button=(page,name)=>page.getByRole('button',{name,exact:true});
const api=(page,site)=>async(action,data,status=200)=>{
  const url=site+'/api/play/'+action;
  const response=data ? await page.request.post(url,{headers:{Origin:site},data}) : await page.request.get(url);
  const value=await response.json();
  assert.equal(response.status(),status,action+' '+(value.error || response.status()));
  return value;
};
async function layout(page,name,width=1280) {
  await page.setViewportSize({width,height:840});
  await page.evaluate(()=>document.fonts.ready);
  await delay(190);
  const {full,client}=await page.evaluate(()=>({full:document.documentElement.scrollWidth,client:document.documentElement.clientWidth}));
  assert.ok(full<=client+1,name+' '+full+' > '+client);
  const folder=process.env.AIGAMES_QA_SHOTS;
  if(folder) {
    await mkdir(folder,{recursive:true});
    await page.screenshot({path:join(folder,name+'.png'),animations:'disabled'});
  }
}

async function lanFlow(browser,{project,env}) {
  const child=fork(join(project,'scripts','serve.mjs'),['lan','--check'],{
    cwd:project,env,execArgv:[],stdio:['ignore','pipe','pipe','ipc'],windowsHide:true,
  });
  let log='';
  for(const stream of [child.stdout,child.stderr]) stream.on('data',data=>log=(log+data).slice(-1600));
  const exit=once(child,'exit');
  try {
    const ready=await Promise.race([once(child,'message'),exit,delay(40000,[],{ref:false})]);
    assert.ok(ready[0]?.site,log);
    const [{site,gameOrigin}]=ready;
    const mobile=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
    mobile.setDefaultTimeout(12000);
    const call=api(mobile,site);
    await mobile.goto(site+'/messages');
    assert.equal(await mobile.locator('footer a[href="/admin"]').count(),0);
    await button(mobile,'注册').tap();
    await mobile.getByLabel('昵称',{exact:true}).fill('移动端玩家');
    await mobile.getByLabel('口令',{exact:true}).fill(randomUUID());
    await button(mobile,'注册并登录').tap();
    await mobile.locator('.inbox-toolbar').waitFor();
    assert.equal((await mobile.context().cookies(site+'/api/play/messages'))[0].path,'/api/play');
    assert.equal((await mobile.context().cookies(gameOrigin+'/games/')).length,0);
    assert.equal((await mobile.request.get(site+'/admin/players')).status(),403);
    assert.equal((await mobile.request.post(site+'/admin/manage/mode')).status(),403);
    await openGame(mobile,site,tide);
    await mobile.locator('[data-launch]').tap();
    const frame=mobile.frameLocator('iframe');
    for(const cell of shortest) await frame.locator('[data-cell="'+cell+'"]').tap();
    await button(mobile,'提交成绩').tap();
    await mobile.locator('.round-receipt').filter({hasText:'7 步'}).waitFor();
    assert.ok((await call('messages')).items.some(m=>m.kind==='rank'));
    await layout(mobile,'lan',375);
    await openGame(mobile,site,metronome);
    await mobile.locator('[data-launch]').tap();
    await mobile.locator('[data-player-state=ready],[data-player-state=playing]').waitFor();
    await mobile.close();
  } finally {
    if (child.connected) child.disconnect();
    if (!await Promise.race([exit,delay(10000,null,{ref:false})])) throw new Error('LAN 未退出 '+log);
    child.stdout.destroy();child.stderr.destroy();
  }
}

test('开放注册、消息、推荐、账号管理和公告', {timeout:290000},async t=>{
  const browser=await launchBrowser(['--no-proxy-server']);
  try {
    await withTestSite(async ctx=>{
      const {site,restart}=ctx;
      const pages=await Promise.all([1,2,3,4].map(()=>browser.newPage({reducedMotion:'reduce'})));
      const [admin,a,b,guest]=pages;
      const errors=[];
      for(const page of pages) {
        page.setDefaultTimeout(14000);
        page.on('pageerror',e=>errors.push(String(e)));
      }
      const [alice,bob,anon]=[a,b,guest].map(p=>api(p,site));
      await setUpAdmin(admin,site,randomUUID());
      for (const game of [tide,metronome]) {
        await upload(admin,site,game);
        await publish(admin);
      }
      const game=(await (await fetch(site+'/api/catalog')).json()).find(g=>g.slug===tide.slug);
      const gate=Promise.withResolvers();
      const slow=await browser.newPage({reducedMotion:'reduce'});
      await slow.route('**/_next/static/**', async route=>{
        if(route.request().resourceType()==='script') await gate.promise;
        await route.continue();
      });
      try {
        await slow.goto(site+'/games/'+game.slug,{waitUntil:'commit'});
        await slow.locator('[data-launch]').waitFor({state:'attached',timeout:9000});
        for (const key of ['launch','fullscreen']) assert.ok(await slow.locator('[data-'+key+']').isDisabled());
      } finally { gate.resolve(); }
      await slow.locator('[data-launch]').click();
      await slow.locator('[data-player-state=ready],[data-player-state=playing]').waitFor();
      await slow.close();
      t.diagnostic('脚本加载前禁止点击，播放器绑定后首次点击成功。');
      await anon('messages',null,401);
      await anon('preferences',null,401);
      for (const action of ['mode','posts','players']) {
        assert.equal((await guest.request.post(site+'/admin/manage/'+action,{headers:{Origin:site}})).status(),403);
      }
      const account={nickname:'海风玩家',password:randomUUID()};
      await bob('register',account);
      assert.equal((await bob('messages')).total,0);
      const score=async proof=>{
        const {token}=await bob('start',{version:game.rankedVersion});
        return bob('submit',{token,proof,score:proof.length});
      };
      await score([1,0,...shortest]);
      const initial=await bob('messages');
      assert.ok(initial.items.some(i=>i.title.includes('初次留名')));
      assert.ok(initial.items.some(i=>i.title.includes('首次上榜')));
      let submitted=false,skipped=false;
      a.on('response',r=>{if (r.url().endsWith('/api/play/submit') && r.ok()) submitted=true;});
      await a.route('**/api/play/board?*',route=>{
        if (submitted && !skipped) {
          skipped=true;
          return route.fulfill({status:503,json:{error:'测试短暂断网'}});
        }
        return route.continue();
      });
      const {nickname,body}=await playTide(a,site);
      assert.ok(skipped,'提交后的第一次榜单读取应模拟失败');
      const before=await alice('messages');
      await alice('submit',body);
      assert.equal((await alice('messages')).total,before.total);
      const down=await bob('messages');
      assert.match(down.items[0].content,/第 1 名变为第 2 名/);
      await alice('messages',{nickname,action:'one',id:down.latest},404);
      await alice('messages',{nickname:account.nickname,action:'through',id:before.latest},409);
      await score(shortest);
      const up=await bob('messages');
      assert.match(up.items[0].content,/第 2 名升至第 1 名/);
      assert.equal(up.items.filter(i=>i.title.includes('初次留名')).length,1);
      assert.equal((await alice('messages')).total,before.total);
      const later=await bob('messages',{nickname:account.nickname,action:'through',id:down.latest});
      assert.equal(later.unread,1);
      t.diagnostic('内测直接注册、双账号升降名次、同分、重复提交、成就去重、已读边界和消息隔离通过。');

      await alice('feedback',{kind:'suggestion',version:game.versionId,content:'请增加通关提示'},201);
      await admin.goto(site+'/admin/feedback');
      await admin.locator('textarea[name=reply]').fill('已补充通关提示，谢谢你的建议。');
      await button(admin,'保存处理').click();
      await admin.waitForURL(/saved=feedback/);
      await admin.locator('.feedback-item select').selectOption('resolved');
      await button(admin,'保存处理').click();
      assert.equal((await alice('messages')).items.filter(i=>i.kind==='feedback').length,1);
      assert.equal((await bob('messages')).total,up.total);
      await a.goto(site+'/messages');
      assert.equal(await a.locator('footer a[href="/admin"]').count(),1);
      await a.locator('.message-bell b').waitFor();
      await a.locator('.feed-row[data-kind=feedback]').filter({hasText:'已补充通关提示'}).waitFor();
      await layout(a,'messages');
      await layout(a,'mobile',320);
      await layout(a,'tablet',800);
      await button(a,'标为已读').first().click();
      await a.locator('.feed-row[data-unread=false]').first().waitFor();
      await button(a,'全部已读').click();
      await a.locator('.message-bell b').waitFor({state:'detached'});
      assert.equal((await alice('messages')).unread,0);
      t.diagnostic('反馈只发给对应玩家，单条和全部已读、提醒角标、320/800/1280 宽度通过。');

      await alice('ratings',{action:'like',nickname,game:tide.slug,liked:true});
      await alice('ratings',{action:'rate',nickname,game:tide.slug,stars:2,content:'希望增加引导',revision:null});
      const prefs=(await alice('preferences')).signals.find(g=>g.slug===tide.slug);
      assert.ok(prefs.plays>=1 && prefs.liked===1 && prefs.stars===2);
      await a.goto(site+'/games?sort=personal');
      await a.locator('.pick-grid-item').first().waitFor();
      assert.equal(await a.locator('.pick-grid-item').count(),1);
      assert.match(await a.locator('.pick-grid-item').innerText(),/节拍摆/);
      await layout(a,'picks',375);
      await guest.goto(site+'/games?sort=personal');
      await guest.locator('.personal-hint').filter({hasText:'综合表现'}).waitFor();
      await guest.evaluate(()=>localStorage.setItem('youzuoji:recent',JSON.stringify(['tide-beacon'])));
      await guest.goto(site);
      await guest.locator('.personal-shelf').waitFor();
      assert.match(await guest.locator('.pick-row strong').first().innerText(),/节拍摆/);
      assert.equal(await guest.locator('.pick-row strong').count(),2);
      await layout(guest,'guest',375);
      t.diagnostic('游客冷启动与最近游玩、账号点赞和评分、低分过滤通过。');

      await admin.goto(site+'/admin/players');
      await admin.getByLabel('搜索昵称').fill('海风');
      await button(admin,'筛选').click();
      const row=admin.locator('.account-entry');
      await row.filter({hasText:account.nickname}).waitFor();
      assert.equal(await row.count(),1);
      await anon('login',account);
      await row.locator('summary').click();
      await row.locator('[name=reason]').fill('测试停用备注');
      await layout(admin,'players');
      await button(row,'确认停用').click();
      await admin.waitForURL(/saved=players/);
      await row.locator('summary').filter({hasText:'恢复账号'}).waitFor();
      await bob('messages',null,401);
      await anon('profile',null,401);
      await bob('login',account,403);
      await row.locator('summary').click();
      await button(row,'确认恢复').click();
      await row.locator('summary').filter({hasText:'停用账号'}).waitFor();
      await bob('messages',null,401);
      await bob('login',account);
      const restoredInbox=await bob('messages');
      assert.deepEqual(restoredInbox.items.filter(m=>m.kind==='moderation').map(m=>m.title),['恢复账号','停用账号']);
      assert.equal(restoredInbox.unread,3);
      assert.ok(!JSON.stringify(restoredInbox).includes('测试停用备注'));
      assert.equal((await bob('board?game='+game.slug)).overall.best.score,7);
      t.diagnostic('昵称筛选、停用时撤销多端会话、恢复后重新登录、原始成绩保留通过。');

      await admin.goto(site+'/admin/site');
      await button(admin,'切换到公开模式').click();
      await button(admin,'切换到内测模式').waitFor();
      await anon('register',{nickname:'自由注册',password:randomUUID()});
      await guest.goto(site);
      assert.equal(await guest.locator('.news-strip').count(),0);
      const editor=admin.locator('.post-editor').first();
      for(const [kind,title] of [['notice','周末活动'],['release','新版消息中心']]) {
        await editor.locator('[name=kind]').selectOption(kind);
        if (kind==='release') await editor.locator('[name=version]').fill('v1.1');
        await editor.locator('[name=title]').fill(title);
        await editor.locator('[name=content]').fill('本次更新已上线，欢迎试玩。');
        await button(editor,'立即发布').click();
        await admin.locator('.post-entry').filter({hasText:title}).waitFor();
      }
      await layout(admin,'site');
      const record=admin.locator('.post-entry').filter({hasText:'新版消息中心'});
      await record.locator('summary').click();
      await record.locator('[name=content]').fill('已支持单条和全部已读。');
      await button(record,'保存修改').click();
      await button(record,'撤回').click();
      await button(record,'重新发布').waitFor();
      await guest.goto(site+'/news');
      assert.equal(await guest.locator('.feed-row').count(),1);
      await button(record,'重新发布').click();
      await button(record,'撤回').waitFor();
      await guest.goto(site+'/news?kind=release');
      assert.equal(await guest.locator('.feed-row').count(),1);
      assert.match(await guest.locator('.feed-row').innerText(),/单条和全部已读/);
      await guest.goto(site+'/news');
      await layout(guest,'news',1280);
      await restart();
      await guest.goto(site);
      await guest.locator('.news-strip').filter({hasText:'v1.1 · 新版消息中心'}).waitFor();
      assert.equal(await guest.locator('.news-strip b').count(),0);
      assert.equal((await alice('messages')).unread,0);
      assert.equal((await bob('messages')).unread,restoredInbox.unread);
      assert.deepEqual(errors,[]);
      t.diagnostic('两种模式开放注册，发布、编辑、撤回、重新发布、分类和重启持久化通过。');
      if(process.env.AIGAMES_TEST_LAN==='1') {
        await lanFlow(browser,ctx);
        t.diagnostic('本机私网地址移动视口触控注册、HTML 7 步提交、ZIP 加载、Cookie 路径与后台拦截通过。');
      }
    });
  } finally {await browser.close();}
});
