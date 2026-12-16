import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { withTestSite } from './site.mjs';
import { launchBrowser, setUpAdmin, upload, publish, openGame, tide, metronome } from './game-flow.mjs';

const button=(page,name)=>page.getByRole('button',{name,exact:true});
const shot=async (locator,name)=>{
  const path=process.env.AIGAMES_QA_SHOTS;
  if (!path) return;
  await mkdir(path,{recursive:true});
  await locator.screenshot({path:join(path,name+'.png'),animations:'disabled'});
};
const fit = async (page,width=320)=>{
  await page.setViewportSize({width,height:900});
  await page.waitForFunction(w=>innerWidth===w && document.fonts.status==='loaded',width);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,page.url());
};
async function register(page,name) {
  const dialog=page.getByRole('dialog',{name:'玩家登录'});
  await button(dialog,'注册').click();
  const form=page.locator('dialog[open] form');
  await form.getByLabel('昵称',{exact:true}).fill(name);
  await form.getByLabel('口令',{exact:true}).fill(randomUUID());
  await button(form,'注册并登录').click();
  await form.waitFor({state:'detached'});
}

test('玩家评价、点赞、管理、推荐与样本门槛', {timeout:240000},async t=>{
  const browser=await launchBrowser();
  try {
    await withTestSite(async ({site,gameOrigin,restart})=>{
      const errors=[];
      async function fresh(){
        const page=await browser.newPage({viewport:{width:1440,height:960},reducedMotion:'reduce'});
        page.setDefaultTimeout(10000);
        page.on('pageerror',error=>errors.push(error.message));
        page.on('response',res=>{if(res.status()>=500)errors.push(res.url())});
        return page;
      }
      const [admin,a,b,guest]=await Promise.all([fresh(),fresh(),fresh(),fresh()]);
      await setUpAdmin(admin,site,randomUUID());
      for(const game of [metronome,tide]) {await upload(admin,site,game); await publish(admin);}
      const catalog=await (await guest.request.get(site+'/api/catalog')).json();
      const slug=metronome.slug, api=site+'/api/play/ratings', path=site+'/admin/ratings';
      const post=(p,data,Origin=site)=>p.request.post(api,{headers:{Origin},data:{game:slug,...data}});
      const get=async(p=guest)=> (await p.request.get(api+'?game='+slug)).json();
      const panel=a.locator('#ratings');
      const nickname='潮声听客', content='节奏越来越快，戴耳机玩更容易踩准。';
      const like={nickname,action:'like',liked:true};
      const rate={nickname,action:'rate',stars:5,content,revision:null};
      assert.equal((await post(guest,rate)).status(),401);
      assert.equal((await guest.request.get(path,{maxRedirects:0})).status(),307);
      assert.equal((await guest.request.post(site+'/admin/manage/ratings',{headers:{Origin:site}})).status(),403);
      await openGame(a,site,metronome);
      await a.getByRole('link',{name:'评价',exact:true}).click();
      await panel.getByRole('radio',{name:'5 星'}).check();
      await panel.getByLabel('游戏短评').fill(content);
      await button(panel,'登录后评价').click();
      await register(a,nickname);
      await button(panel,'发布评价').waitFor();
      assert.equal(await panel.getByLabel('游戏短评').inputValue(),content);
      assert.equal(await panel.getByRole('radio',{name:'5 星'}).isChecked(),true);
      assert.equal((await get()).votes,0);
      await button(panel,'发布评价').click();
      await button(panel,'修改评价').waitFor();
      await button(panel,'点赞游戏').click();
      await button(panel,'取消点赞').waitFor();
      await button(panel,'取消点赞').click();
      await button(panel,'点赞游戏').waitFor();
      assert.equal((await get()).likes,0);
      const tries=await Promise.all([post(a,like),post(a,like)]);
      assert.ok(tries.every(r=>r.ok()));
      const first=await get(a);
      assert.deepEqual([first.votes,first.likes,first.mine.content],[1,1,content]);
      assert.equal((await post(a,like,gameOrigin)).status(),403);
      assert.equal((await post(a,rate)).status(),409);
      assert.equal((await post(a,{...rate,stars:2.5})).status(),400);
      assert.equal((await post(a,{...rate,content:'评'.repeat(301)})).status(),400);
      assert.equal((await post(a,{...rate,nickname:'其他玩家'})).status(),409);
      await button(panel,'修改评价').click();
      await panel.getByRole('radio',{name:'4 星'}).check();
      await button(panel,'保存修改').click();
      await button(panel,'修改评价').waitFor();
      assert.equal((await post(a,{...rate,revision:first.mine.revision})).status(),409);
      const changed=await get(a);
      assert.equal(changed.average,4);
      assert.equal(changed.votes,1);
      const pub=await get();
      assert.equal(pub.mine,null);
      assert.equal(pub.liked,false);
      assert.deepEqual(Object.keys(pub.comments.items[0]).sort(),['at','content','nickname','stars']);
      assert.deepEqual(pub.distribution,[0,0,0,1,0]);
      t.diagnostic('游客权限、登录后保留草稿、发布修改、重复点赞去重、跨站和过期编辑保护通过。');

      await openGame(b,site,metronome);
      const bp=b.locator('#ratings');
      await button(bp,'点赞游戏').click();
      await register(b,'节拍旅人');
      await button(bp,'取消点赞').waitFor();
      assert.equal((await post(b,{action:'delete',revision:changed.mine.revision,nickname:'节拍旅人'})).status(),409);
      await bp.getByRole('radio',{name:'5 星'}).check();
      await button(bp,'发布评价').click();
      await button(bp,'修改评价').waitFor();
      assert.equal((await get()).comments.total,1);
      const two=await get();
      assert.deepEqual([two.average,two.likes,two.votes],[4.5,2,2]);
      await guest.goto(site);
      assert.equal(await guest.locator('.home-hero').getAttribute('data-scene'),tide.slug);
      await openGame(guest,site,metronome);
      await guest.locator('.public-reviews').getByText(content).waitFor();
      await shot(guest.locator('#ratings'),'reviews');
      await fit(guest);
      await shot(guest.locator('#ratings'),'reviews-mobile');
      await a.goto(site+'/me');
      await a.locator('.my-ratings a').filter({hasText:'4 星'}).waitFor();
      await a.locator('.my-ratings a').first().click();
      await button(panel,'修改评价').waitFor();

      await admin.goto(path);
      const row=admin.locator('tr[data-game="metronome"]');
      assert.match(await row.innerText(),/样本不足/);
      const review=admin.locator('.managed-rating').filter({hasText:nickname});
      await button(review,'隐藏评价').click();
      await button(review,'恢复展示').waitFor();
      assert.deepEqual([(await get()).average,(await get()).comments.total],[5,0]);
      await a.reload();
      await panel.getByText('已被管理员隐藏').waitFor();
      await button(panel,'修改评价').click();
      await panel.getByLabel('游戏短评').fill(content+' <b>再试一局</b>');
      await button(panel,'保存修改').click();
      await button(panel,'修改评价').waitFor();
      assert.equal((await get()).comments.total,0);
      await button(review,'恢复展示').click();
      await admin.getByRole('alert').filter({hasText:'已经更新'}).waitFor();
      await button(review,'恢复展示').click();
      await button(review,'隐藏评价').waitFor();
      assert.equal((await get()).comments.total,1);
      await guest.reload();
      await guest.locator('.public-reviews').getByText(/<b>再试一局/).waitFor();
      assert.equal(await guest.locator('.public-reviews b').count(),0);
      t.diagnostic('个人中心、评分与短评分开计数、纯文本展示、隐藏后编辑与管理员复核通过。');

      // Controlled reports only in this temporary database. Identical gameplay counts, different outcomes.
      for (const game of catalog) {
        const finished=game.slug===slug;
        for(let i=0;i<5;i++){
          const report=await guest.request.post(site+'/api/play/visit',{headers:{Origin:site},data:{
            version:game.versionId,id:randomUUID(),state:'ready',seq:1,load:300,visible:2800,playing:2500,
            starts:1,finishes:finished?1:0,closed:true,
          }});
          assert.ok(report.ok());
        }
      }
      await admin.goto(path);
      assert.match(await row.innerText(),/完成率高/);
      await button(row,metronome.title).click();
      await admin.locator('.quality-details').getByText(/星级/).waitFor();
      await shot(admin.locator('.quality-table'),'quality');
      await fit(admin);
      await fit(admin,1440);
      await guest.goto(site);
      assert.equal(await guest.locator('.home-hero').getAttribute('data-scene'),slug);
      assert.equal(await guest.locator('#explore .game-card h3').first().innerText(),metronome.title);
      await guest.goto(site+'/games');
      const card=guest.locator('.game-card').first();
      assert.equal(await card.locator('h3').innerText(),metronome.title);
      assert.match(await card.locator('.card-ratings').innerText(),/4.5/);
      await fit(guest);
      for(const [sort,title] of [['最新上架',tide.title],['评分最高',metronome.title],['点赞最多',metronome.title]]) {
        await guest.getByRole('link',{name:sort}).click();
        await guest.locator('.library-sort a[aria-current]').filter({hasText:sort}).waitFor();
        assert.equal(await card.locator('h3').innerText(),title);
      }
      await admin.goto(site+'/admin/library');
      await admin.locator('select[name=featured]').first().selectOption(tide.slug);
      await button(admin,'保存推荐').click();
      await admin.getByText('首页推荐已更新。').waitFor();
      await guest.goto(site);
      assert.equal(await guest.locator('.home-hero').getAttribute('data-scene'),tide.slug);
      t.diagnostic('满 5 份样本后，低快退和高完成的作品进入首位，手动精选、游戏库排序、桌面和窄屏通过。');

      const ops=admin.locator('.ops-row').filter({hasText:metronome.title});
      await button(ops,'下架').click();
      await button(ops,'重新上架').waitFor();
      assert.equal((await guest.request.get(api+'?game='+slug)).status(),404);
      assert.equal((await post(a,like)).status(),404);
      await guest.goto(site+'/games');
      assert.equal(await guest.locator('.game-card').count(),1);
      await button(ops,'重新上架').click();
      await button(ops,'下架').waitFor();
      await restart();
      assert.deepEqual([(await get()).votes,(await get()).likes],[2,2]);
      await a.reload();
      await button(panel,'删除评价').click();
      await button(panel,'确认删除').click();
      await button(panel,'发布评价').waitFor();
      const remaining=await get();
      assert.deepEqual([remaining.votes,remaining.average,remaining.likes,remaining.comments.total],[1,5,2,0]);
      t.diagnostic('上下架隔离、重启保存和删除本人评价通过，删除不影响点赞。');
      for(let n=0;n<6;n++){
        const writer=await browser.newContext();
        try {
          const nickname='短评玩家'+n;
          const registered=await writer.request.post(site+'/api/play/register',{
            headers:{Origin:site},data:{nickname,password:randomUUID()},
          });
          assert.ok(registered.ok());
          assert.ok((await post(writer,{...rate,nickname,content:'短评编号 '+n})).ok());
        } finally { await writer.close(); }
      }
      await openGame(guest,site,metronome);
      await button(guest.locator('#ratings'),'下一页').click();
      await guest.locator('.public-reviews').getByText('短评编号 0').waitFor();
      assert.equal(await guest.locator('.public-reviews article').count(),1);
      await restart({AIGAMES_RATE_RATINGS:'1/60'});
      const attempt=()=>post(b,{action:'like',nickname:'节拍旅人',game:tide.slug,liked:true});
      const firstAttempt=await attempt();
      const blocked=firstAttempt.ok() ? await attempt() : firstAttempt;
      assert.equal(blocked.status(),429);
      assert.ok(Number(blocked.headers()['retry-after'])>0);
      assert.equal((await get()).votes,7);
      assert.deepEqual(errors,[]);
      t.diagnostic('短评分页独立于纯星级投票，限流和重启后的读取通过。');
    });
  } finally { await browser.close(); }
});
