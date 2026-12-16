import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {withTestSite} from './site.mjs';
import {launchBrowser,setUpAdmin,upload,publish,tide} from './game-flow.mjs';
import {games} from '../../examples/season/games.mjs';
import {realtime} from '../../examples/season/rules.mjs';
import {solve} from '../season-plays.mjs';

const shots=process.env.AIGAMES_QA_SHOTS;
async function shot(node,name) {
  if(!shots)return;
  await mkdir(shots,{recursive:true});
  await node.screenshot({path:join(shots,name+'.png'),animations:'disabled'});
}
test('内置挑战版 · 管理员上传、升级、筛选、34 款实玩并上榜',{timeout:400000},async t=>{
  const browser=await launchBrowser();
  try {
    await withTestSite(async ({site,gameOrigin,restart})=>{
      const admin=await browser.newPage({reducedMotion:'reduce'});
      const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
      const errors=[];
      for(const p of [page,admin]){
        p.setDefaultTimeout(12000);
        p.on('pageerror',e=>errors.push(e.message));
      }
      await setUpAdmin(admin,site,randomUUID());
      await upload(admin,site,tide);await publish(admin);
      await admin.goto(site+'/admin');
      await admin.locator('.collection-samples summary').click();
      await admin.getByRole('link',{name:'填入《山雾茶铺 · 挑战版》资料',exact:true}).click();
      await admin.locator('input[name=slug][value=tea-stall]').waitFor();
      await admin.locator('input[type=file]').setInputFiles('examples/season/tea-stall.zip');
      await admin.getByRole('button',{name:'上传并预览'}).click();
      await admin.getByText('草稿 · tea-stall.zip',{exact:true}).waitFor();
      await publish(admin);
      await restart({AIGAMES_RATE_SUBMIT:'100/60',AIGAMES_RATE_START:'100/60'},({project,env})=>{
        const run=script=>execFileSync(process.execPath,['scripts/'+script+'.mjs'],{cwd:project,env,encoding:'utf8',windowsHide:true});
        run('install-collection');
        assert.match(run('install-season'),/新增 29 升级 4/);
        assert.match(run('install-season'),/新增 0 升级 0/);
      });
      await admin.goto(site+'/admin/dashboard');
      await admin.getByLabel('磁盘空间').waitFor();
      await admin.goto(site+'/admin/ratings');
      await admin.getByRole('button',{name:/待复核/}).click();
      await admin.getByText(/暂无达到复核条件/).waitFor();
      await shot(admin,'review');
      await page.goto(site+'/games');
      await page.locator('.chips').getByText('经营',{exact:true}).tap();
      await page.waitForURL(/category=business/);
      await page.locator('.chips [aria-current=page]').filter({hasText:'经营'}).waitFor();
      assert.equal(await page.locator('.game-card').count(),5);
      await page.selectOption('select[name=level]','轻松');
      await page.selectOption('select[name=input]','触屏');
      await page.getByRole('button',{name:'筛选',exact:true}).tap();
      await page.waitForURL(/level=/);
      assert.deepEqual(await page.locator('.game-card h3').allTextContents(),['山雾茶铺']);
      const response=await page.request.post(site+'/api/play/register',{headers:{Origin:site},data:{nickname:'登岛测试员',password:randomUUID()}});
      assert.equal(response.status(),200);
      // Observe the actual game seed inside the isolated test frame. Scores and SDK messages are untouched.
      await page.addInitScript(origin=>{
        if(!location.href.startsWith(origin+'/games/'))return;
        const random=crypto.getRandomValues.bind(crypto);
        crypto.getRandomValues=values=>{
          const actual=random(values);
          if(values instanceof Uint32Array&&values.length===1)window.testRoundSeed=values[0]||1;
          return actual;
        };
      },gameOrigin);
      const catalog=await (await page.request.get(site+'/api/catalog')).json();
      assert.equal(catalog.length,43);
      for (const game of games) {
        const {slug}=game;
        try {
          const info=catalog.find(g=>g.slug===slug);
          assert.equal(info.ruleset,game.ruleset);
          assert.ok(info.rankedVersion);
          await page.goto(site+'/games/'+slug);
          await page.locator('[data-launch]').tap();
          await page.locator('[data-player-state=ready]').waitFor();
          const frame=page.frames().find(f=>f.url().startsWith(gameOrigin));
          assert.ok(frame);
          if(slug==='tide-beacon')await shot(page.locator('iframe'),'welcome');
          await frame.locator('#play').tap();
          const seed=await frame.evaluate(()=>window.testRoundSeed);
          assert.ok(seed);
          const {proof,score}=solve(slug,seed);
          await page.locator('[data-player-state=playing]').waitFor();
          if(!realtime.includes(slug))await shot(page.locator('iframe'),slug);
          const overflow=await frame.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);
          assert.equal(overflow,false);
          if(realtime.includes(slug)){
            for(const key of proof.steps) {
              await delay(260);
              await frame.locator('[data-op="'+(key%100)+'"]').tap();
            }
          }else if(['hill-slide','gravity-well'].includes(slug)){
            for(const key of proof.steps) {
              await frame.locator('[data-op="'+key+'"]').tap();
              await delay(1240);
            }
          }else{
            await frame.evaluate(moves=>{
              for(const move of moves){
                const control=document.querySelector('[data-op="'+move+'"]');
                if(!control||control.disabled)throw Error('Unavailable control '+move);
                control.click();
              }
            },proof.steps);
          }
          await page.locator('[data-player-state=finished]').waitFor();
          const submitted=page.waitForResponse(r=>r.url()===site+'/api/play/submit');
          await page.getByRole('button',{name:'提交成绩',exact:true}).click();
          const result=await submitted;
          const data=await result.json();
          assert.equal(result.status(),200,data.error);
          if(!realtime.includes(slug))assert.equal(data.score,score);
          await page.locator('.round-receipt').waitFor();
          t.diagnostic(game.title+' · '+data.score+game.unit);
        } catch(e) {await shot(page,'failure');throw new Error(slug+' '+e.message,{cause:e});}
      }
      assert.deepEqual(errors,[]);
      await restart();
      const board=await (await page.request.get(site+'/api/play/board?game=tide-beacon')).json();
      assert.ok(board.overall.best);
    });
  } finally {await browser.close();}
});
