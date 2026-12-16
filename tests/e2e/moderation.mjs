import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { withTestSite } from './site.mjs';
import { launchBrowser,setUpAdmin,upload,publish,tide } from './game-flow.mjs';

const btn=(p,name)=>p.getByRole('button',{name,exact:true});
const shortest=[1,2,7,8,13,14,19];
async function layout(page,name,width=1280) {
  await page.setViewportSize({width,height:880});
  await page.evaluate(()=>document.fonts.ready);
  const size=await page.evaluate(()=>document.documentElement.scrollWidth);
  assert.ok(size<=width+1,name+' width '+size);
  if (process.env.AIGAMES_QA_SHOTS) {
    await mkdir(process.env.AIGAMES_QA_SHOTS,{recursive:true});
    await page.screenshot({path:join(process.env.AIGAMES_QA_SHOTS,name+'.png'),animations:'disabled'});
  }
}
test('举报、排行榜纠错、资料处置、限时处罚、通知与操作日志',{timeout:340000},async t=>{
  const browser=await launchBrowser();
  try {
    await withTestSite(async ({site,databaseFile,restart})=>{
      const pages=await Promise.all([1,2,3,4].map(()=>browser.newPage({reducedMotion:'reduce'})));
      const [admin,a,b,guest]=pages,errors=[];
      for (const p of pages) {
        p.setDefaultTimeout(10500);
        p.on('pageerror',e=>errors.push(e.message));
        p.on('response',r=>{if (r.status()>=500) errors.push(r.status()+' '+new URL(r.url()).pathname);});
      }
      const api=p=>async (path,data,status=200)=>{
        const url=site+'/api/play/'+path;
        const r=data?await p.request.post(url,{headers:{Origin:site},data}):await p.request.get(url);
        const result=await r.json();
        assert.equal(r.status(),status,path+' '+(result.error||r.status()));
        return result;
      };
      const [alice,bob,anon]=[a,b,guest].map(api);
      const manage=async (path,form,page=admin,origin=site)=>page.request.post(site+'/admin/manage/'+path,
        {form,headers:{Origin:origin},maxRedirects:0});
      const update=async (scope,name)=>{
        await Promise.all([admin.waitForEvent('response',r=>r.request().method()==='POST'&&r.url().includes('/admin/manage/')),
          btn(scope,name).click()]);
        await admin.locator('.tool-notice').waitFor();
        assert.equal(await admin.locator('.form-error').count(),0,await admin.locator('main').innerText());
      };
      const note='管理员的内部核实说明';
      const visit=path=>admin.goto(site+'/admin/'+path);
      const actions=async (scope,value,confirm)=>{
        await scope.locator('select[name=action]').selectOption(value);
        await scope.locator('input[name=reason]').fill(note);
        await update(scope,confirm);
      };
      await setUpAdmin(admin,site,randomUUID());
      await upload(admin,site,tide);
      await publish(admin);
      const game=(await(await fetch(site+'/api/catalog')).json())[0];
      const version=game.rankedVersion,gameUrl=site+'/games/'+game.slug;
      for(const path of ['leaderboards','reports','logs']) {
        await guest.goto(site+'/admin/'+path);
        assert.equal(new URL(guest.url()).searchParams.get('next'),path);
      }
      for(const path of ['players','reports','scores']){
        assert.equal((await manage(path,{},guest)).status(),403);
        assert.equal((await manage(path,{},admin,'https://outside.invalid')).status(),403);
      }
      await anon('report',{},401);
      const name='光影旅客',nickname='枫林寻路';
      await alice('register',{nickname:name,password:randomUUID()});
      await bob('register',{nickname,password:randomUUID()});
      const post=async (player,proof)=>{
        const {token}=await player('start',{version});
        const body={token,score:proof.length,proof};
        await player('submit',body);
        return body;
      };
      const board=()=>bob('board?game='+game.slug);
      const slow=[1,0,...shortest];
      await post(alice,slow);
      await post(bob,slow);
      const best=await post(alice,shortest);
      assert.equal((await board()).overall.best.rank,2);
      const key=(await board()).week.entries[0].reportKey;
      const scoreReport={nickname,source:'score',kind:'score',name,game:game.slug,key,period:'week',reason:'成绩有问题'};
      await alice('report',{...scoreReport,nickname:name},400);
      await bob('report',{...scoreReport,key:'bogus'},409);
      const file=async (label,reason,kind)=>{
        await btn(b,label).click();
        const form=b.locator('dialog.report-dialog[open]');
        if(kind) await form.locator('select').selectOption(kind);
        await form.locator('textarea').fill(reason);
        if(!kind) await layout(b,'dialog',375);
        await btn(form,'提交举报').click();
        await form.getByText(/已提交。处理结果/).waitFor();
        await btn(form,'知道了').click();
      };
      await b.goto(gameUrl);
      await file('举报'+name+'的成绩','核实一下这次七步成绩');
      await bob('report',scoreReport,409);
      await visit('reports');
      const card=admin.locator('.report-card');
      const resolve=async action=>actions(card,action,'确认处理');
      await card.filter({hasText:'七步成绩'}).waitFor();
      await layout(admin,'reports');await layout(admin,'reports-mobile',320);
      const mismatch=await manage('reports',{id:'1',action:'hide',reason:note});
      assert.match(mismatch.headers().location,/error=/);
      await resolve('withdraw');
      const repeated=await manage('reports',{id:'1',action:'withdraw',reason:note});
      assert.match(repeated.headers().location,/error=/);
      const tied=await board();
      assert.deepEqual(tied.overall.entries.map(e=>e.rank),[1,1]);
      assert.deepEqual(tied.week.entries.map(e=>e.score),[9,9]);
      assert.equal((await alice('profile')).history.total,1);
      await alice('submit',best,409);
      assert.equal((await alice('discovery')).completed,true);
      assert.match((await bob('messages')).items[0].title,/举报 #1 已处理/);
      await visit('leaderboards?period=withdrawn');
      const entry=admin.locator('.score-entry');
      await entry.locator('summary').click();
      const ref=await entry.locator('[name=score]').inputValue();
      const old=await entry.locator('[name=revision]').inputValue();
      assert.notEqual(key,ref);
      await entry.locator('[name=reason]').fill(note);
      await update(entry,'确认恢复');
      assert.equal((await board()).overall.best.rank,2);
      assert.match((await manage('scores',{score:ref,revision:old,action:'restore',reason:note})).headers().location,/error=/);
      await bob('report',scoreReport,409);
      await visit('leaderboards');
      await layout(admin,'boards');await layout(admin,'boards-mobile',320);
      await admin.getByLabel('搜索昵称').fill(nickname);
      await btn(admin,'筛选').click();
      await entry.locator('.place').filter({hasText:'#2'}).waitFor();
      await entry.getByText('历史成绩').click();
      await entry.filter({hasText:'有效'}).waitFor();
      await visit('leaderboards?period=history&q='+encodeURIComponent(name));
      assert.equal(await entry.count(),2);
      t.diagnostic('管理权限、提交凭证、重复举报、撤销后并列、恢复、排名筛选和历史查询通过。');

      const rating={action:'rate',game:game.slug,nickname:name,stars:4,content:'这是一条测试短评',revision:null};
      const r=await alice('ratings',rating);
      await b.reload();
      await file('举报'+name+'的短评','请核对这条短评');
      await visit('reports');
      await resolve('hide');
      assert.equal((await bob('ratings?game='+game.slug)).votes,0);
      await a.goto(site+'/account');
      await a.locator('[name=avatar]').setInputFiles('youcuo-web/public/art/bend-courier.png');
      await a.locator('[name=bio]').fill('主页测试说明');
      await a.locator('[name=visible]').check();
      await btn(a,'保存资料').click();
      await a.locator('.save-status').waitFor();
      const profile=site+'/players/'+(await alice('account')).card.publicId;
      await b.goto(profile);
      await file('举报'+name+'的公开主页','核对当前头像');
      await a.locator('[name=bio]').fill('资料已变更');
      await Promise.all([a.waitForResponse(r=>r.url().endsWith('/api/play/card')&&r.ok()),btn(a,'保存资料').click()]);
      await visit('reports');
      await card.getByText(/原内容已改变/).waitFor();
      assert.match((await manage('reports',{id:'3',action:'avatar',reason:note})).headers().location,/error=/);
      await resolve('handled');
      await b.reload();
      await file('举报'+name+'的公开主页','核对新头像');
      await visit('reports');
      await resolve('avatar');
      assert.equal((await alice('account')).card.avatar,null);
      assert.equal((await alice('account')).card.bio,'资料已变更');
      await b.reload();
      await file('举报'+name+'的公开主页','请核对该账号','player');
      await visit('reports');
      await resolve('mute');
      await alice('ratings',{...rating,revision:r.mine.revision},403);
      const person=async ()=>{
        await visit('players?q='+encodeURIComponent(name));
        await admin.getByText('资料与限制',{exact:true}).click();
        await admin.locator('#restrictions').waitFor();
      };
      const control=async (action,label)=>actions(admin.locator('#restrictions'),action,'确认'+label);
      await person();
      await layout(admin,'controls');await layout(admin,'controls-mobile',320);
      await control('bio','清除简介');
      assert.equal((await alice('account')).card.bio,'');
      await control('scores','限制上榜');
      const {token}=await alice('start',{version});
      await alice('submit',{token,proof:shortest,score:7},403);
      await visit('players?status=mute');
      assert.equal(await admin.locator('.account-entry').count(),1);
      await visit('players?status=scores');
      assert.equal(await admin.locator('.account-entry').count(),1);
      await person();
      await control('unmute','解除禁言');
      await alice('submit',{token,proof:shortest,score:7},403);
      await control('unscores','解除上榜限制');
      await alice('submit',{token,proof:shortest,score:7});
      const own=await alice('ratings?game='+game.slug);
      await alice('ratings',{...rating,revision:own.mine.revision});
      t.diagnostic('短评、公开主页和账号举报，过期内容拦截、清除资料、禁言和上榜限制独立生效与解除通过。');
      await visit('logs');
      await layout(admin,'logs');await layout(admin,'logs-mobile',320);
      await admin.locator('.audit-row').filter({hasText:note}).first().waitFor();
      const notices=await alice('messages');
      assert.ok(notices.items.some(m=>m.kind==='moderation'));
      for(const page of [notices,await bob('messages')]) assert.doesNotMatch(JSON.stringify(page),/管理员的内部核实说明|核对新头像/);
      await b.goto(site+'/messages');
      await b.locator('.feed-row[data-kind=moderation]').first().waitFor();
      await bob('report',scoreReport,429);
      // A guest can sign in from the report dialog. Submitting remains a separate explicit action.
      await guest.goto(profile);
      await btn(guest,'举报'+name+'的公开主页').click();
      const guestModal=guest.locator('dialog.report-dialog[open]');
      await btn(guestModal,'注册').click();
      await guestModal.locator('[name=nickname]').fill('临时体验玩家');
      await guestModal.locator('[name=password]').fill(randomUUID());
      await btn(guestModal,'注册并登录').click();
      await guestModal.getByLabel('问题说明').fill('核实公开资料');
      await btn(guestModal,'提交举报').click();
      await btn(guestModal,'知道了').click();
      await visit('reports');
      await resolve('dismiss');
      assert.match((await anon('messages')).items[0].content,/未发现违规/);
      await person();
      await control('mute','临时禁言');
      const oldReview=(await alice('ratings?game='+game.slug)).mine;
      await alice('ratings',{...rating,revision:oldReview.revision},403);
      const oldCard=(await alice('account')).card;
      const tryCard=async extra=>a.request.post(site+'/api/play/card',{headers:{Origin:site},
        multipart:{nickname:name,revision:oldCard.revision,...extra}});
      assert.equal((await tryCard({visible:'yes',bio:'尝试公开新内容'})).status(),403);
      assert.equal((await tryCard({bio:''})).status(),200);
      assert.equal((await guest.request.get(profile)).status(),404);
      await restart({},()=>{
        const scratch=new DatabaseSync(databaseFile);
        try {
          scratch.prepare("UPDATE player_restrictions SET until_at=? WHERE kind='mute'").run(Date.now()-1);
          // More than a page of players, including ties. The public list still stops at ten.
          for(let n=1;n<=16;n++) {
            const id=randomUUID(),hash=randomUUID();
            scratch.prepare("INSERT INTO players VALUES (?,?,?,'','')").run(id,'test'+n,'测试玩家'+n);
            scratch.prepare('INSERT INTO ranked_rounds VALUES (?,?,?,?)').run(hash,version,id,Date.now()+3600000);
            scratch.prepare('INSERT INTO ranked_scores VALUES (?,?,?,?)').run(hash,id,9+n,Date.now());
          }
        } finally { scratch.close(); }
      });
      await alice('ratings',{...rating,revision:oldReview.revision});
      await visit('players?status=mute');
      assert.equal(await admin.locator('.account-entry').count(),0);
      assert.equal((await board()).week.entries.length,10);
      await visit('leaderboards?period=week');
      assert.equal(await entry.count(),15);
      await admin.getByRole('link',{name:'下一页',exact:true}).click();
      await entry.locator('.place').filter({hasText:'#18'}).waitFor();
      assert.equal(await entry.count(),3);
      await visit('reports?status=closed');
      assert.equal(await card.count(),6);
      const db=new DatabaseSync(databaseFile,{readOnly:true});
      try {
        assert.equal(db.prepare('SELECT count(*) n FROM moderation_log WHERE report_id IS NOT NULL').get().n,6);
        assert.equal(db.prepare('SELECT count(*) n FROM ranked_scores').get().n,20);
        assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
        assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
      } finally {db.close();}
      assert.deepEqual(errors,[]);
      t.diagnostic('处理日志、站内消息、隐私边界、重启持久化和外键完整性通过。');
    });
  } finally {await browser.close();}
});
