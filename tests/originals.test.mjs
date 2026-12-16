import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {unzipSync} from 'fflate';
import {solve} from '../scripts/echo-layouts.mjs';
import {maxProofBytes} from '../src/shared/game-protocol.mjs';
import {digests} from '../src/shared/original-digests.mjs';
import {levels,replay} from '../examples/originals/echo-express/rules.mjs';
import {breakdown,points} from '../examples/originals/echo-express/score.mjs';
import {trace,take,LIMIT} from '../examples/originals/echo-express/engine.mjs';
import {create,market,route,play,appraisal,beacons,stats,cargo,lightFee,restoreVoyage,replay as scoreVoyage,MAX_ACTIONS} from '../examples/originals/mist-voyage/rules.mjs';
function journey(seed,ship=0){
  const s=create(seed,ship),steps=[];
  function use(id){
    if(!play(s,id))return false;
    steps.push(id);return true;
  }
  for(let i=0;!s.done;i++){
    if(s.incident!==null)use(81);
    for(let j=0;j<6;j++)while(s.goods[j])use(10+j);
    use(70);use(71);
    if(beacons.includes(s.at)&&s.gold>=lightFee(s)+80)use(75);
    if(s.lights.length===3&&s.at===0&&s.day>=20){use(77);break;}
    const to=[1,2,3,7,11,10,9,8,4,0][i%10];
    const r=route(s,to);
    if(!r||s.food<r.food||s.hp<=r.harm)throw Error('Unexpected voyage blockage at '+s.at);
    while(cargo(s)<stats(s).hold){
      const offer=s.goods.map((n,k)=>{
        const {buy,stock}=market(s,k);
        const sale=market(s,k,to,s.day+r.days).sell;
        return {k,profit:sale*(1-n*.023)-buy,buy,stock};
      }).filter(o=>o.profit>2&&o.buy<=s.gold-30&&o.stock).sort((a,b)=>b.profit-a.profit)[0];
      if(!offer||!use(offer.k))break;
    }
    if(!use(20+to))throw Error('Route failed');
  }
  return {s,proof:{seed,ship,steps}};
}

test('原创发行包和站点封面与当前代码、榜单指纹一致',()=>{
  const sha=b=>createHash('sha256').update(b).digest('hex');
  for(const [slug,digest] of Object.entries(digests)){
    const archive=readFileSync('examples/originals/'+slug+'.zip');
    const files=unzipSync(archive);
    assert.equal(digest.archive,sha(archive));
    assert.deepEqual(Object.keys(files).sort(),Object.keys(digest.files).sort());
    for(const [name,bytes] of Object.entries(files)){
      assert.equal(digest.files[name],sha(bytes));
      if(/\.(mjs|css)$/.test(name)){
        const file=name==='runtime.mjs'?name:slug+'/'+name;
        assert.equal(sha(readFileSync('examples/originals/'+file,'utf8').replaceAll('\r\n','\n')),sha(bytes),'请重建 '+name);
      }
    }
    assert.equal(sha(files['cover.svg']),sha(readFileSync('youcuo-web/public/art/originals/'+slug+'.svg')));
  }
});

test('五章 60 个独立关卡逐步寻路、重放计分，完整记录未超出上报限制',()=>{
  assert.equal(levels.length,60);
  assert.equal(new Set(levels.map(b=>b.cells)).size,60);
  const proof=[];
  let echoes=0,ticks=0;
  for(const [i,b] of levels.entries()){
    const line=solve(b);
    assert.ok(line,'第 '+(i+1)+' 关缺少可行路线');
    const run=take(b,line);
    assert.ok(run);
    ticks+=run.total;echoes+=run.echoes;
    proof.push(line);
    assert.deepEqual(breakdown(points(proof)),{levels:i+1,echoes,seconds:ticks/5});
    assert.ok(points(proof)>points(proof.slice(0,-1)));
    assert.equal(take(b,line.slice(0,-1)),null);
  }
  assert.equal(replay(proof),points(proof));
  assert.equal(replay([...proof,proof[0]]),null);
  assert.equal(replay([proof[0]+'!']),null);
  assert.equal(replay([]),null);
  const worst=levels.map(b=>Array(b.max+1).fill('.'.repeat(LIMIT)).join('/'));
  assert.ok(Buffer.byteLength(JSON.stringify(worst))<=maxProofBytes);
});
test('每轮 20 秒、限次停时、门锁、路线合法性和排序',()=>{
  const first=levels[0],ice=levels[36];
  assert.equal(trace(first,[],'RRR').state.p,first.start+2);
  assert.equal(trace(first,[],'F'),null);
  assert.equal(trace(ice,[],'F'.padEnd(12,'.')).state.clock,0);
  assert.equal(trace(ice,[],'F.F'),null);
  assert.equal(trace(first,[],'.'.repeat(101)),null);
  for(const wrong of ['UURR/',null,23,{},'/.','XYZ','UD/UD','RRR/LLLL'])
    assert.equal(replay([wrong]),null);
  assert.ok(points(['a'.repeat(100)])>points(['b/b']));
  assert.ok(points(['a/b'])>points(['a/bb']));
});

test('三种船型各跑 100 张随机海图，三塔目标可达且回放清算一致',()=>{
  for(let ship=0;ship<3;ship++)for(let seed=1;seed<=100;seed++){
    const {proof,s}=journey(seed,ship);
    assert.equal(s.map.length,12);
    assert.equal(new Set(s.map.map(p=>p.hire)).size,6);
    assert.equal(s.lights.length,3);
    assert.ok(s.done&&s.gold>=0&&s.hp>0);
    assert.equal(scoreVoyage(proof),appraisal(s).total);
    assert.equal(scoreVoyage({...proof,steps:[...proof.steps,76]}),null);
    assert.ok(Buffer.byteLength(JSON.stringify(proof))<=maxProofBytes);
  }
});
test('海上事件、委托、招募、休整、自动结算和续玩以操作记录为准',()=>{
  const s=create(739),steps=[];
  const turn=id=>{assert.equal(play(s,id),true,'操作 '+id);steps.push(id);};
  const proof={seed:s.seed,ship:0,steps};
  assert.equal(play(s,77),false);
  assert.equal(play(s,31),false);
  assert.equal(play(s,10),false);
  assert.equal(play(s,61),false);
  turn(72);
  for(let i=0;i<s.order.qty;i++)turn(s.order.item);
  turn(20+s.order.to);
  assert.notEqual(s.incident,null);
  assert.equal(play(s,76),false);
  turn(81);turn(73);
  assert.equal(s.deliveries,1);
  turn(50+s.map[s.at].hire);
  turn(40);
  assert.deepEqual(restoreVoyage(proof),s);
  assert.equal(scoreVoyage({...proof,gold:1000000}),null);
  while(!s.done)turn(76);
  assert.ok(s.day>64);
  assert.equal(scoreVoyage(proof),appraisal(s).total);
  for(const bad of [[-1],[99],[1.2],[null],[77],['2'],[31],Array(MAX_ACTIONS+1).fill(0)])
    assert.equal(restoreVoyage({...proof,steps:bad}),null);
  assert.equal(restoreVoyage({...proof,seed:0}),null);
  assert.equal(restoreVoyage({...proof,ship:5}),null);
});
