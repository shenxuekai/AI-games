import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir,readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate';
import { withTestSite } from './site.mjs';
import { launchBrowser,setUpAdmin,publish } from './game-flow.mjs';

const btn=(scope,name)=>scope.getByRole('button',{name,exact:true});
async function screen(page,part,width=1280){
  await page.setViewportSize({width,height:950});
  await page.evaluate(()=>document.fonts.ready);
  const size=await page.evaluate(()=>document.documentElement.scrollWidth);
  assert.ok(size<=width+1,part+' overflow '+size);
  if (process.env.AIGAMES_QA_SHOTS){
    const folder=process.env.AIGAMES_QA_SHOTS;
    await mkdir(folder,{recursive:true});
    await page.screenshot({path:join(folder,part+'.png'),animations:'disabled'});
  }
}
const playerApi=(page,site)=>async (action,data,status=200)=>{
  const url=site+'/api/play/'+action;
  const response=data?await page.request.post(url,{data,headers:{Origin:site}}):await page.request.get(url);
  assert.equal(response.status(),status,action+' '+response.status());
  return response.json();
};
const cases=[
  ['sequence','逐星',6,[1,2,3,4,5,6]],['path','小径',5,[1,2,6,7,11]],
  ['pairs','拾贝',3,[0,3,1,5,2,4]],['casual','趣味冲刺',6,[1,2,3,4,5,6]],
];
async function play(page,mode,steps){
  await page.locator('[data-launch]').click();
  const f=page.frameLocator('iframe');
  await btn(f,'开始挑战').click();
  for (const step of steps) {
    if(mode==='pairs'||mode==='path') await f.locator('[data-tile="'+step+'"]').click();
    else await btn(f,String(step)).click();
  }
  await page.locator('[data-player-state=finished]').waitFor();
}
test('游戏接入、休闲与认证榜、头像、公开分享、设备及恢复码', {timeout:330000},async t=>{
  const browser=await launchBrowser();
  try {await withTestSite(async ({site,databaseFile,restart})=>{
    const [admin,a,b,c]=await Promise.all([1,2,3,4].map(()=>browser.newPage({reducedMotion:'reduce'})));
    const errors=[];
    for(const p of [admin,a,b,c]){
      p.setDefaultTimeout(12000);p.on('pageerror',e=>errors.push(e.message));
      p.on('response',r=>{if(r.status()>=500) errors.push(r.status()+' '+new URL(r.url()).pathname);});
    }
    const [one,two,three]=[a,b,c].map(p=>playerApi(p,site));
    const nickname='浮岛旅人',password=randomUUID(),identity={nickname,password};
    await setUpAdmin(admin,site,randomUUID());
    assert.equal((await c.request.get(site+'/admin/integration/template?format=kit')).status(),403);
    const kit=unzipSync(await(await admin.request.get(site+'/admin/integration/template?format=kit')).body());
    assert.ok(kit['prompt.txt'] && kit['youzuoji.js']);
    const zip=zipSync({'index.html':kit['path.html']});
    const fileFor=mode=>({
      name:mode+(mode==='path'?'.zip':'.html'),mimeType:mode==='path'?'application/zip':'text/html',
      buffer:Buffer.from(mode==='path'?zip:mode==='casual'?strToU8(strFromU8(kit['sequence.html']).replace('Youzuoji.finish(moves.length, { order, moves })','Youzuoji.finish(moves.length)')):kit[mode+'.html']),
    });
    const prepare=async (mode,title,slug='studio-'+mode,file=fileFor(mode))=>{
      const fromKit=mode==='sequence'||mode==='path'||mode==='pairs';
      await admin.goto(site+'/admin?sample='+(fromKit?'kit-'+mode:'star-garden'));
      await admin.locator('[name=title]').fill(title);
      await admin.locator('[name=slug]').fill(slug);
      await admin.locator('[name=bundle]').setInputFiles(file);
      if (fromKit) assert.equal(await admin.locator('[name=board_mode]').inputValue(),mode);
      else await admin.locator('[name=board_mode]').selectOption(mode);
      if(mode!=='local'){
        await admin.locator('[name=board_title]').fill(title+'榜');
        if(mode==='casual') await admin.locator('[name=board_max]').fill('8');
      }
    };
    await one('register',identity);
    for(const [mode,title,value,steps] of cases) {
      await prepare(mode,title);
      if(mode==='path') {
        await admin.locator('#configure').scrollIntoViewIfNeeded();
        await screen(admin,'wizard',1280);await screen(admin,'wizard-narrow',320);
        await admin.setViewportSize({width:1280,height:900});
      }
      await btn(admin,'上传并预览').click();
      await admin.locator('.trial').waitFor();
      await btn(admin,'手机预览').click();
      await play(admin,mode,steps);
      await admin.locator('.trial-result').filter({hasText:mode==='casual'?'范围检查通过':'复算通过'}).waitFor();
      await admin.locator('.diagnostics').filter({hasText:/\d+ px/}).waitFor();
      if(mode==='path') await screen(admin,'checked',1280);
      const id=admin.url().split('/').at(-1);
      const trial=site+'/admin/actions/verify/'+id;
      assert.equal((await a.request.post(trial,{data:{},headers:{Origin:site}})).status(),403);
      assert.equal((await admin.request.post(trial,{data:{score:9999,proof:[]},headers:{Origin:site}})).status(),400);
      await publish(admin);
      const game=(await(await fetch(site+'/api/catalog')).json()).find(g=>g.slug==='studio-'+mode);
      assert.equal(game.ranking.kind,mode);
      assert.equal(game.ranking.title,title+'榜');
      assert.equal(game.rankedVersion,id);
      assert.ok(!('definition' in game));
      const board='board?game='+game.slug;
      assert.equal((await one(board)).overall.entries.length,0);
      const {token}=await one('start',{version:id});
      const bad={token,proof:[1,99],score:9999};
      await one('submit',bad,400);
      if(mode==='casual') await one('submit',{token,score:2.5},400);
      else await one('submit',{token,proof:steps,score:value+1},400);
      await a.goto(site+'/games/'+game.slug);
      await play(a,mode,steps);
      await btn(a,'提交成绩').click();
      await a.locator('.round-receipt').filter({hasText:'第 1 名'}).waitFor();
      const rank=(await one(board)).overall.best;
      assert.equal(rank.score,value);
      assert.ok(!('publicId' in rank));
      if(mode==='casual') {
        assert.match(await a.locator('.board-trust').innerText(),/未复算/);
        await btn(a,'分享游戏').click();
        const link=await a.getByLabel('分享内容').inputValue();
        assert.ok(link.endsWith('/games/studio-casual'));
        await btn(a,'关闭分享').click();
        await screen(a,'casual',375);
      }
      t.diagnostic(mode+' · 实玩预览、上榜、异常拒绝及玩家状态通过。');
    }
    await prepare('casual','重名','studio-path');
    await btn(admin,'上传并预览').click();
    await admin.getByRole('alert').filter({hasText:'不同的榜单规则'}).waitFor();
    await admin.locator('[name=slug]').fill('tide-beacon');
    await btn(admin,'上传并预览').click();
    await admin.getByRole('alert').filter({hasText:'平台认证包'}).waitFor();
    await prepare('local','静态检测','studio-local',{name:'basic.html',mimeType:'text/html',
      buffer:Buffer.from('<html><head><title>demo</title></head><body><img src="bad.png"></body></html>')});
    await btn(admin,'上传并预览').click();
    await admin.locator('.diagnostics').filter({hasText:'bad.png'}).waitFor();
    await admin.locator('.diagnostics').filter({hasText:'device-width'}).waitFor();
    await publish(admin);
    assert.equal((await one('profile')).history.total,4);
    await one('board?game=studio-local',null,404);
    t.diagnostic('赛制冲突及认证包保护、静态资源缺失、移动视口和本机模式通过。');

    await three('account',null,401);
    await two('login',identity);
    const other=await three('register',{nickname:'岛主旅人',password:randomUUID()});
    assert.ok(other.player);
    const account=await one('account');
    assert.equal(account.card.publicId,null);
    assert.equal(account.devices.length,2);
    assert.ok(!JSON.stringify(account).includes('token'));
    await three('account',{action:'revoke',nickname:other.player.nickname,id:account.devices[0].id},404);
    await a.goto(site+'/account');
    await a.locator('input[name=avatar]').setInputFiles({name:'avatar.png',mimeType:'image/png',buffer:Buffer.from('bad')});
    await btn(a,'保存资料').click();
    await a.getByRole('alert').filter({hasText:'静态'}).waitFor();
    await a.locator('input[name=avatar]').setInputFiles({name:'avatar.png',mimeType:'image/png',
      buffer:await readFile('youcuo-web/public/art/bend-courier.png')});
    await a.locator('[name=bio]').fill('解谜爱好者 · <b>你好</b>');
    await a.locator('[name=visible]').check();
    await btn(a,'保存资料').click();
    await a.locator('.save-status').waitFor();
    await screen(a,'settings',1280);await screen(a,'settings-mobile',320);
    const {card}=await one('account');
    assert.match(card.avatar,/^data:image\/webp;base64,/);
    assert.ok(card.publicId);
    const url=site+'/players/'+card.publicId;
    await c.goto(url);
    await c.locator('.public-awards span').first().waitFor();
    assert.match(await c.locator('.player-banner').innerText(),/<b>你好<\/b>/);
    assert.doesNotMatch(await c.locator('main').innerText(),/历史成绩|我的反馈|恢复码|设备|收藏/);
    await screen(c,'public',1280);await screen(c,'public-mobile',320);
    assert.equal((await three('board?game=studio-path')).overall.entries[0].publicId,card.publicId);
    await a.goto(site+'/me');
    await a.locator('.personal-best').first().waitFor();
    await a.locator('.personal-best').filter({hasText:'小径'}).getByRole('button',{name:'分享成绩'}).click();
    const shared=await a.locator('dialog[open] textarea').inputValue();
    assert.match(shared,/5 步/);
    const scoreUrl=shared.split('\n').at(-1);
    await c.goto(scoreUrl);
    await c.locator('.player-podium').filter({hasText:'5 步'}).waitFor();
    await screen(c,'score-mobile',375);
    await a.goto(site+'/account');
    await a.locator('[name=visible]').uncheck();
    await btn(a,'保存资料').click();
    await a.locator('.save-status').waitFor();
    assert.equal((await c.request.get(url)).status(),404);
    assert.equal((await c.request.get(scoreUrl)).status(),404);
    assert.equal((await three('board?game=studio-path')).overall.entries[0].publicId,undefined);
    await a.locator('[name=visible]').check();
    await btn(a,'保存资料').click();
    await a.getByRole('link',{name:/查看主页/}).waitFor();
    assert.notEqual((await one('account')).card.publicId,card.publicId);
    assert.equal((await c.request.get(url)).status(),404);
    t.diagnostic('头像重编码、私有资料、公开主页、分享游戏与成绩、关闭分享后旧链接失效通过。');

    await btn(a,'退出该设备').click();
    await a.getByText('已退出 1 个登录会话。').waitFor();
    await two('account',null,401);
    await two('login',identity);
    await btn(a,'刷新列表').click();
    await btn(a,'退出其他设备').click();
    await a.locator('.device-row').nth(1).waitFor({state:'detached'});
    await two('account',null,401);
    const issue=async (password,rotate=false)=>{
      await a.locator('.code-panel [name=current]').fill(password);
      await btn(a,rotate?'重新生成恢复码':'生成恢复码').click();
      const input=a.getByLabel('一次性恢复码');
      await input.waitFor();
      const code=await input.inputValue();
      await btn(a,'我已保存').click();
      return code;
    };
    const first=await issue(password);
    const code=await issue(password,true);
    assert.notEqual(first,code);
    const next=randomUUID();
    await two('recover',{nickname,code:first,password:next},400);
    await restart();
    const saved=await one('account');
    assert.equal(saved.card.bio,card.bio);
    assert.equal(saved.devices.length,1);
    assert.ok(saved.codeIssued && !JSON.stringify(saved).includes(code));
    const db=new DatabaseSync(databaseFile,{readOnly:true});
    try {
      assert.ok(!JSON.stringify(db.prepare('SELECT * FROM player_recovery').all()).includes(code.replaceAll('-','')));
      assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
    } finally {db.close();}
    await b.goto(site+'/recover');
    await b.locator('[name=nickname]').fill(nickname);
    await b.locator('[name=code]').fill(code);
    await b.locator('[name=password]').fill(next);
    await b.locator('[name=confirm]').fill(next);
    await btn(b,'重置口令').click();
    await b.getByText(/口令已重置/).waitFor();
    await two('recover',{nickname,code,password:randomUUID()},400);
    await one('account',null,401);
    await two('login',identity,401);
    await two('login',{nickname,password:next});
    await one('login',{nickname,password:next});
    await a.goto(site+'/account');
    await a.locator('.password-panel summary').click();
    const updated=randomUUID();
    for (const [name,v] of [['current',next],['password',updated],['confirm',updated]]) await a.locator('.password-panel [name='+name+']').fill(v);
    await btn(a,'修改并退出登录').click();
    await a.waitForURL(/\/me/);
    await one('account',null,401);await two('account',null,401);
    await one('login',{nickname,password:next},401);
    await one('login',{nickname,password:updated});
    assert.equal((await one('profile')).history.total,4);
    assert.equal((await one('account')).codeIssued,0);
    assert.deepEqual(errors,[]);
    t.diagnostic('多设备隔离及撤销、恢复码轮换和一次性重置、修改口令后所有会话失效及重启保存通过。');
  });}finally{await browser.close();}
});
