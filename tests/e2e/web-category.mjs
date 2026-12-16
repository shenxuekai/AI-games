import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {withTestSite} from './site.mjs';
import {launchBrowser, setUpAdmin, upload, publish, tide, metronome} from './game-flow.mjs';

test('网络收集按在架版本的署名归类，并保留原玩法', {timeout:240000}, async () => {
  const browser = await launchBrowser();
  try {
    await withTestSite(async ({site}) => {
      const admin = await browser.newPage({reducedMotion:'reduce'});
      const player = await browser.newPage({viewport:{width:360,height:800},reducedMotion:'reduce'});
      for (const p of [admin,player]) p.setDefaultTimeout(10000);
      const titles = async () => (await player.locator('.game-card h3').allTextContents()).sort();
      const check = async (path, expected) => {
        const response = await player.goto(site+path);
        assert.equal(response.status(),200,path);
        assert.deepEqual(await titles(), [...expected].sort(),path);
        assert.ok(await player.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),path);
      };
      await setUpAdmin(admin,site,randomUUID());
      const original = await upload(admin,site,tide);
      await publish(admin);
      await upload(admin,site,metronome);
      await check('/categories/web',[]);
      await publish(admin);
      await check('/categories/web',[metronome.title]);
      // A credited revision of an otherwise uncredited test fixture. No slug allowlist.
      await admin.goto(site+'/admin?sample=1');
      await admin.locator('input[name=source_author]').fill('测试作者');
      await admin.locator('input[name=source_url]').fill('https://example.org/games/test');
      await admin.locator('input[name=source_license]').fill('测试许可');
      await admin.locator('input[type=file]').setInputFiles('examples/tide-beacon.html');
      await admin.getByRole('button',{name:'上传并预览'}).click();
      await admin.getByText('草稿 · tide-beacon.html',{exact:true}).waitFor();
      await check('/categories/web',[metronome.title]);
      await publish(admin);
      const both = [tide.title,metronome.title];
      for (const path of ['/','/categories']) {
        await player.goto(site+path);
        assert.match(await player.locator('.category-tile.web').innerText(),/2 款/);
      }
      await player.locator('.category-tile.web').click();
      await player.waitForURL(site+'/categories/web');
      await player.getByRole('heading',{name:'网络收集',exact:true}).waitFor();
      assert.deepEqual(await titles(),both.sort());
      await player.locator('.web-genres').getByText('解谜',{exact:true}).click();
      await player.waitForURL(/genre=puzzle/);
      assert.deepEqual(await titles(),[tide.title]);
      await check('/categories/puzzle',[tide.title]);
      await check('/search?q=测试作者',[tide.title]);
      await check('/games?category=web&sort=latest',both);
      assert.equal(await player.locator('.web-badge').count(),2);
      await player.selectOption('select[name=level]','轻松');
      await player.getByRole('button',{name:'筛选',exact:true}).click();
      await player.waitForURL(/level=/);
      assert.equal(new URL(player.url()).searchParams.get('category'),'web');
      assert.deepEqual(await titles(),[tide.title]);
      await player.goto(site+'/games/'+tide.slug);
      await player.locator('.detail-badges').getByRole('link',{name:'网络收集'}).click();
      await player.waitForURL(site+'/categories/web');
      await admin.goto(site+'/admin/library');
      await admin.selectOption('select[name=category]','网络收集');
      await admin.getByRole('button',{name:'筛选'}).click();
      await admin.waitForURL(/category=/);
      assert.equal(await admin.locator('.ops-row').count(),2);
      const row=admin.getByRole('article',{name:metronome.title,exact:true});
      await row.getByRole('button',{name:'下架',exact:true}).click();
      await row.getByRole('button',{name:'重新上架'}).waitFor();
      await check('/games?category=web',[tide.title]);
      await row.getByRole('button',{name:'重新上架'}).click();
      await row.getByRole('button',{name:'下架',exact:true}).waitFor();
      await check('/categories/web',both);
      await admin.goto(original);
      await publish(admin,'恢复此版本');
      await check('/categories/web',[metronome.title]);
      await check('/categories/puzzle',[tide.title]);
    });
  } finally { await browser.close(); }
});
