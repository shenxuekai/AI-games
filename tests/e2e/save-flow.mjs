import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

export async function checkSaves({browser,page,site,password,diagnostic}){
  const nickname='远洋邮差';
  const post=(p,route,data)=>p.request.post(site+'/api/play/'+route,{headers:{Origin:site},data});
  const player=await browser.newPage({viewport:{width:1200,height:840},reducedMotion:'reduce'});
  const outsider=await browser.newPage();
  const game='mist-voyage';
  const games=await (await player.request.get(site+'/api/catalog')).json();
  const version=games.find(g=>g.slug===game).versionId;
  const url=site+'/api/play/save?game='+game+'&version='+version;
  const cloud=async p=>(await p.request.get(url)).json();
  const client=p=>p.frameLocator('iframe');
  const action=(p,id)=>client(p).locator('[data-action="'+id+'"]').first().click();
  const sync=p=>p.locator('[data-save-panel]').filter({hasText:'云存档已同步'}).waitFor();
  const saveAfter=async(p,fn,status=200)=>{
    const r=p.waitForResponse(r=>r.url()===site+'/api/play/save'&&r.request().method()==='POST');
    await fn();const reply=await r;assert.equal(reply.status(),status);
    if(status===200)await sync(p);
  };
  for(const p of [player,outsider])p.setDefaultTimeout(11000);
  const path='/games/'+game;
  const start=async p=>{
    await p.goto(site+path);
    await p.locator('[data-launch]').click();
    await client(p).locator('main button').first().waitFor();
  };
  try{
    assert.equal((await post(player,'login',{nickname,password})).status(),200);
    const other=await cloud(player);
    assert.ok(other.save.revision>=1);
    assert.deepEqual(other.save.data,(await cloud(page)).save.data);
    assert.equal((await post(outsider,'save',{game,version})).status(),401);
    assert.equal((await post(outsider,'register',{nickname:'岸上旅人',password:randomUUID()})).status(),200);
    assert.equal((await cloud(outsider)).save,null);
    const valid={owner:other.owner,game,version,base:other.save.revision,data:other.save.data};
    assert.equal((await post(outsider,'save',valid)).status(),403);
    assert.equal((await post(page,'save',{...valid,version:'mismatch'})).status(),412);
    assert.equal((await post(page,'save',{...valid,data:{best:5,voyage:{seed:2,ship:0,steps:[20]}}})).status(),400);
    assert.equal((await post(page,'save',{...valid,data:{bad:'x'.repeat(54000)}})).status(),413);
    assert.equal((await cloud(page)).save.revision,valid.base);
    diagnostic('账号隔离、过期版本、非法航程和超限校验通过');
    await start(page);
    await action(page,'choose');await action(page,'mode-2');await action(page,'talent-1');
    await action(page,'new');
    await saveAfter(page,()=>action(page,'cmd-0'));
    const ship=(await cloud(page)).save.data.voyage;
    assert.equal(ship.mode,2);assert.equal(ship.talent,1);assert.deepEqual(ship.steps,[0]);
    await player.goto(site+'/me');
    const card=player.locator('.save-card').filter({hasText:'雾海商路'});
    await card.getByRole('link',{name:'继续游戏'}).click();
    await client(player).locator('header').filter({hasText:'货 1/12'}).waitFor();
    await action(player,'trade');
    await saveAfter(page,()=>action(page,'cmd-0'));
    await saveAfter(player,()=>action(player,'cmd-10'),409);
    const dialog=player.getByRole('dialog',{name:'选择保留的进度'});
    await dialog.waitFor();
    await dialog.screenshot({path:'.aigames/goal-qa/conflict.png'});
    await dialog.getByRole('button',{name:'使用云端'}).click();
    await client(player).locator('header').filter({hasText:'货 2/12'}).waitFor();
    await action(player,'trade');
    await saveAfter(page,()=>action(page,'cmd-10'));
    await saveAfter(player,()=>action(player,'cmd-0'),409);
    await saveAfter(player,()=>dialog.getByRole('button',{name:'保留本机'}).click());
    assert.deepEqual((await cloud(page)).save.data.voyage.steps,[0,0,0]);
    diagnostic('第二台设备从个人中心直接续航，两个冲突选项均通过');
    await player.context().setOffline(true);
    await action(player,'cmd-10');
    await player.locator('[data-save-panel]').filter({hasText:'暂存本机'}).waitFor();
    await saveAfter(player,()=>player.context().setOffline(false));
    assert.deepEqual((await cloud(page)).save.data.voyage.steps,[0,0,0,10]);
    assert.equal((await cloud(outsider)).save,null);
    await player.goto(site+'/me');
    await player.locator('.save-card').filter({hasText:'回声速递'}).getByRole('link',{name:'继续游戏'}).click();
    await client(player).locator('header').filter({hasText:/初灯街区.*02/}).waitFor();
    diagnostic('离线恢复和跨设备继续配送通过');
  }catch(error){
    await player.screenshot({path:'.aigames/goal-qa/device-failure.png'}).catch(()=>{});
    throw error;
  }finally{await player.close();await outsider.close();}
}
