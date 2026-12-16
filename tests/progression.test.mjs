import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {unzipSync,strFromU8} from 'fflate';
import {solve} from '../scripts/echo-layouts.mjs';
import {maps,decode,challenge,dayNumber,dailyLevel,echoGrowth,restoreEcho,rating,totalStars} from '../examples/originals/echo-express/progress.mjs';
import {replay as delivery} from '../examples/originals/echo-express/rules.mjs';
import {replay as sailing,restoreVoyage,play,appraisal,bonds,events,create,paired} from '../examples/originals/mist-voyage/rules.mjs';
import {advance,restoreSea,seaGrowth,ending} from '../examples/originals/mist-voyage/progress.mjs';
import {oldVoyage} from '../src/server/originals.mjs';
import {saveSdkSource} from '../src/shared/save-sdk.mjs';

test('全部主线和隐藏地图均能取得三星，好友码只接受可验证的完成路线',()=>{
  assert.equal(maps.length,66);
  const routes=maps.map(b=>solve(b));
  for(const [i,path] of routes.entries()){
    assert.equal(rating(i,path),3);
    assert.deepEqual(decode(challenge(i,path)),{n:i,path});
    assert.equal(decode(challenge(i,path.slice(0,-1))),null);
  }
  for(const code of ['ES1-67-U','ES1-1-X','ES1-1-','<b>test</b>','ES1-1-'+'.'.repeat(1000)])assert.equal(decode(code),null);
  const g=restoreEcho(routes.slice(0,60));
  assert.equal(totalStars(g),180);
  assert.equal(delivery(routes),null);
  assert.equal(restoreEcho({records:[],bonus:routes.slice(60)}),null);
  const full=restoreEcho({...g,bonus:routes.slice(60),suit:3,souvenir:'UURR/UDRRRRUURRLLDDRRDRRDUU'});
  assert.ok(full);
  const growth=echoGrowth(full);
  assert.equal(growth.unlocks.length,5);
  assert.ok(growth.achievements.includes('隐秘专线'));
  assert.equal(growth.canResume,false);
  assert.equal(rating(0,'UURR/'+'.'.repeat(40)+routes[0].split('/')[1]),2);
});
test('北京时间换日，任务单独存储，旧路线按原格式载入',()=>{
  const d=dayNumber(Date.parse('2026-12-16T15:59:59Z'));
  assert.equal(dayNumber(Date.parse('2026-12-16T16:00:00Z')),d+1);
  assert.notEqual(dailyLevel(d),dailyLevel(d+1));
  const old=[solve(maps[0])];
  const progress=restoreEcho(old);
  assert.equal(restoreEcho({...progress,daily:{day:d,path:'U'}}),null);
  const next=restoreEcho({...progress,daily:{day:d,path:solve(maps[dailyLevel(d)])}});
  assert.equal(delivery(next.records),delivery(old));
  assert.ok(echoGrowth(next).achievements.includes('每日准点'));
});
test('海况、天赋、船型均可重放，旧赛制拒绝新规则，升级前存档可恢复',()=>{
  for(let ship=0;ship<5;ship++)for(let mode=0;mode<3;mode++)for(let talent=0;talent<3;talent++){
    const log={seed:21,edition:2,ship,mode,talent,steps:[]};
    const active=restoreVoyage(log);
    assert.ok(active);
    assert.equal(active.up[1],talent===1?1:0);
    assert.equal(appraisal(active).factor,[80,100,135][mode]);
    log.steps=[21,81,20];
    const port=restoreVoyage(log);
    if(port.incident!==null)log.steps.push(81);
    log.steps.push(...Array(6).fill(76),77);
    const end=restoreVoyage(log);
    assert.ok(end.done);
    assert.equal(sailing(log),appraisal(end).total);
    assert.equal(oldVoyage.replay(log),null);
    const g=restoreSea({best:12});
    advance(g,end,log);
    assert.ok(g.endings[ending(end)]);
    assert.equal(g.voyage,null);
    assert.equal(seaGrowth(g).canResume,false);
  }
  const legacy={seed:721,ship:1,steps:[0,21,81]};
  assert.equal(restoreVoyage(legacy).modern,false);
  assert.deepEqual(restoreSea({best:40,voyage:legacy,unlocked:[true,true]}).voyage,legacy);
  for(const obj of [{mode:3,talent:0},{mode:0,talent:-1},{talent:0},{mode:1,talent:3}])
    assert.equal(restoreVoyage({...legacy,edition:2,...obj}),null);
});
test('13 种海上奇遇可通过种子触发，两种选择按记录复算，船员搭配与结局独立生效',()=>{
  const found=new Set();
  for(let seed=1;seed<=1000&&found.size<events.length;seed++){
    const log={seed,edition:2,mode:1,talent:1,ship:0,steps:[5,21]};
    const s=restoreVoyage(log);if(!s||found.has(s.incident))continue;
    found.add(s.incident);
    for(const id of [80,81]){
      const choice=restoreVoyage(log);
      assert.ok(play(choice,id));
      assert.deepEqual(restoreVoyage({...log,steps:[...log.steps,id]}),choice);
    }
  }
  assert.equal(found.size,13);
  for(const [i,[,a,b]] of bonds.entries()){
    const s=create(8,0,1,1);
    s.crew=[a];assert.ok(!paired(s,i));
    s.crew.push(b);assert.ok(paired(s,i));
  }
  const base=create(118,0,1,1);
  const outcomes=[{lights:[3,8,11]},{visited:Array(12)},{gold:2500},{deliveries:5},{ruins:2},{rescues:1},{}];
  outcomes.forEach((fields,i)=>assert.equal(ending({...base,...fields}),i));
});
test('工具包与两个发行包内嵌相同的可独立使用的存档 SDK',()=>{
  for(const game of ['youzuoji-kit','originals/echo-express','originals/mist-voyage']){
    const zip=unzipSync(readFileSync('examples/'+game+'.zip'));
    assert.equal(strFromU8(zip['youzuoji-save.js']),saveSdkSource);
  }
});
