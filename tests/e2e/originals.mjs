import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {unzipSync,zipSync,strToU8} from 'fflate';
import {randomUUID} from 'node:crypto';
import test from 'node:test';
import {launchBrowser,publish,setUpAdmin} from './game-flow.mjs';
import {checkSaves} from './save-flow.mjs';
import {withTestSite} from './site.mjs';
import {breakdown} from '../../examples/originals/echo-express/score.mjs';

test('两款原创游戏 · 上传、触屏通关、续玩、回放及双榜持久化',{timeout:360000},async t=>{
  const browser=await launchBrowser();
  try{
    await withTestSite(async ({site,gameOrigin,restart})=>{
      const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
      const admin=await browser.newPage();
      const errors=[];
      for(const p of [page,admin]){
        p.on('pageerror',e=>errors.push(e.message));
        p.setDefaultTimeout(10000);
      }
      await setUpAdmin(admin,site,randomUUID());
      await admin.goto(site+'/admin?sample=echo-express');
      await admin.locator('input[name=slug][value="echo-express"]').waitFor();
      await admin.locator('input[type=file]').setInputFiles('examples/originals/echo-express.zip');
      await admin.getByRole('button',{name:'上传并预览'}).click();
      await admin.getByText('草稿 · echo-express.zip',{exact:true}).waitFor();
      await publish(admin);
      await restart({},({project,env})=>{
        const install=()=>execFileSync(process.execPath,['scripts/install-originals.mjs'],{cwd:project,env,encoding:'utf8',windowsHide:true});
        assert.match(install(),/新增 1/);
        assert.match(install(),/新增 0/);
      });
      let frame;
      const action=id=>frame.locator('[data-action="'+id+'"]');
      const tap=id=>action(id).tap();
      async function open(slug){
        await page.goto(site+'/games/'+slug);
        await page.locator('[data-launch]').tap();
        await page.frameLocator('iframe').locator('main button').first().waitFor();
        frame=page.frames().find(f=>f.url().startsWith(gameOrigin+'/'));
        assert.ok(frame);
        assert.ok(await frame.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      }
      async function submit(){
        await page.locator('[data-player-state=finished]').waitFor();
        const pending=page.waitForResponse(r=>r.url()===site+'/api/play/submit');
        await page.getByRole('button',{name:'提交成绩',exact:true}).click();
        const reply=await pending,body=await reply.json();
        assert.equal(reply.status(),200,body.error);
        await page.locator('.round-receipt').waitFor();
        return body.score;
      }
      const scores={},password=randomUUID();
      const synced=()=>page.locator('[data-save-panel]').filter({hasText:'云存档已同步'}).waitFor();
      try {
        await page.goto(site+'/');
        assert.equal(await page.locator('#originals a').count(),2);
        await open('echo-express');
        await tap('play');
        const canvas=frame.locator('canvas');
        const tile=async(x,y)=>{
          const box=await canvas.boundingBox();
          await canvas.tap({position:{x:box.width*(50*x-18)/464,y:box.height*(50*y-18)/272}});
        };
        await tile(3,1);
        await frame.locator('#plates .on').waitFor();
        await tap('lock');
        await tile(7,1);
        await frame.locator('#parcels').filter({hasText:'1 / 1'}).waitFor();
        await tile(9,3);
        await page.getByRole('button',{name:'登录后提交',exact:true}).click();
        const dialog=page.getByRole('dialog');
        await dialog.getByRole('button',{name:'注册',exact:true}).click();
        await dialog.getByLabel('昵称',{exact:true}).fill('远洋邮差');
        await dialog.getByLabel('口令',{exact:true}).fill(password);
        await dialog.getByRole('button',{name:'注册并登录',exact:true}).click();
        const score=scores['echo-express']=await submit();
        assert.equal(breakdown(score).levels,1);
        assert.equal(breakdown(score).echoes,1);
        await page.getByRole('table',{name:'本周成绩'}).getByText(/1关 · 1影/).waitFor();
        await tap('watch');
        await action('back').waitFor();
        await action('next').waitFor();
        await tap('share');assert.match(await frame.locator('#share').inputValue(),/^ES1-1-/);
        await page.getByRole('button',{name:'导入游客进度'}).click();
        await page.getByRole('button',{name:'确认导入'}).click();
        await synced();
        await open('echo-express');
        assert.match(await action('play').textContent(),/第 2 关/);
        await tap('levels');await tap('level-0');await tap('menu');await tap('best');
        await action('back').waitFor();await tap('back');
        t.diagnostic('回声速递 · '+JSON.stringify(breakdown(score)));
        await open('mist-voyage');
        await tap('choose');
        assert.ok(await action('ship-1').isDisabled());
        await tap('new');
        const paid=(await action('cmd-0').textContent()).split(' ')[1];
        await tap('cmd-0');
        await synced();
        await open('mist-voyage');
        await tap('continue');
        await frame.locator('header').filter({hasText:'货 1/12'}).waitFor();
        const sail=async i=>{
          await frame.locator('[data-port="'+i+'"]').tap();
          await tap('cmd-'+(20+i));
          if(await action('cmd-81').count())await tap('cmd-81');
        };
        await sail(1);
        assert.equal(await frame.locator('.trade strong').first().textContent(),'1 / '+paid);
        await tap('cmd-10');
        await tap('dock');
        for(const id of [70,71])if(await action('cmd-'+id).isEnabled())await tap('cmd-'+id);
        await tap('chart');
        await sail(0);
        await tap('dock');
        for(let i=0;i<6;i++)await tap('cmd-76');
        await tap('book');
        await tap('retire');
        await tap('cmd-77');
        const voyage=scores['mist-voyage']=await submit();
        assert.ok(voyage>0);await synced();
        t.diagnostic('雾海商路 · '+voyage+' 分');
        await open('mist-voyage');
        assert.equal(await action('continue').count(),0);
        await page.goto(site+'/me');
        await page.locator('.save-grid').getByText('首次签收').waitFor();
        assert.equal(await page.locator('.save-card').count(),2);
        await page.locator('.save-grid').screenshot({path:'.aigames/goal-qa/cards.png'});
        await checkSaves({browser,page,site,password,diagnostic:s=>t.diagnostic(s)});
        // An ordinary, unranked uploaded ZIP can opt in without any entry in the built-in catalogue.
        const kit=unzipSync(await(await admin.request.get(site+'/admin/integration/template?format=kit')).body());
        const html='<html><body><main></main><script src="youzuoji.js"></script><script src="youzuoji-save.js"></script>'+
          '<script type="module">Youzuoji.ready();const old=await YouzuojiSave.load();'+
          'const b=document.createElement("button");b.textContent=old?.page??"开始";'+
          'b.onclick=()=>YouzuojiSave.save({schema:1,page:"书签已恢复",inventory:["花瓣"]});document.querySelector("main").append(b);</script></body></html>';
        assert.ok(kit['youzuoji-save.js']);
        const archive=zipSync({'youzuoji-save.js':kit['youzuoji-save.js'],'youzuoji.js':kit['youzuoji.js'],'index.html':strToU8(html)});
        await admin.goto(site+'/admin?sample=star-garden');
        await admin.locator('[name=title]').fill('云书签');
        await admin.locator('[name=slug]').fill('bookmark-demo');
        await admin.locator('[name=board_mode]').selectOption('local');
        await admin.locator('[name=bundle]').setInputFiles({name:'bookmark.zip',mimeType:'application/zip',buffer:Buffer.from(archive)});
        await admin.getByRole('button',{name:'上传并预览'}).click();
        await admin.getByText('草稿 · bookmark.zip',{exact:true}).waitFor();
        await publish(admin);
        await open('bookmark-demo');
        await frame.getByRole('button',{name:'开始'}).click();
        await synced();
        await open('bookmark-demo');
        await frame.getByRole('button',{name:'书签已恢复'}).waitFor();
        t.diagnostic('后台工具包独立接入无榜单游戏，读取游戏自定义 JSON 通过');
        assert.deepEqual(errors,[]);
        await restart();
        for(const [slug,expected] of Object.entries(scores)){
          const data=await (await page.request.get(site+'/api/play/board?game='+slug)).json();
          assert.equal(data.overall.best.score,expected);
        }
      }catch(error){
        t.diagnostic(JSON.stringify(errors));
        t.diagnostic((await frame?.locator('body').innerText({timeout:800}).catch(()=>''))?.slice(0,420)??'未进入游戏');
        t.diagnostic((await page.locator('[data-save-panel]').first().textContent({timeout:800}).catch(()=>''))??'');
        await page.screenshot({path:'.aigames/originals-shots/failure.png'}).catch(()=>{});
        throw error;
      }
    });
  }finally{await browser.close();}
});
