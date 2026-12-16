import test from 'node:test';
import assert from 'node:assert/strict';
import {games} from '../examples/season/games.mjs';
import {replay} from '../examples/season/rules.mjs';
import {solve} from './season-plays.mjs';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {digests} from '../src/shared/season-digests.mjs';
import {unzipSync} from 'fflate';
const hash=data=>createHash('sha256').update(data).digest('hex');

test('30 款新作与 4 款进阶版的包和资源均匹配',()=>{
  assert.equal(games.length,34);
  assert.equal(new Set(games.map(g=>g.slug)).size,34);
  assert.equal(games.filter(g=>g.ruleset==='v2').length,4);
  for(const g of games){
    const zip=readFileSync('examples/season/'+g.slug+'.zip'),exp=digests[g.slug];
    assert.equal(hash(zip),exp.archive);
    const files=unzipSync(zip);
    assert.deepEqual(Object.keys(files),Object.keys(exp.files));
    for(const [name,bytes] of Object.entries(files)){
      assert.equal(hash(bytes),exp.files[name]);
      if(name==='index.html')continue;
      const source=name==='cover.svg'?'youcuo-web/public/art/season/'+g.slug+'.svg':'examples/season/'+name;
      assert.equal(hash(readFileSync(source,'utf8').replaceAll('\r\n','\n')),exp.files[name],source+' 需重新打包');
    }
  }
});
for(const {slug,title} of games)test(title+' 多个种子均能结算，复算拒绝截断、非法和越界操作',()=>{
  for(const seed of [1,829,49182,20261215,4294967295]){
    const {proof,score,stage,time}=solve(slug,seed);
    assert.equal(replay(slug,proof,time),score);
    const stages={'tide-beacon':5,'orchard-pairs':3,'prism-dock':3,'paper-bridge':3};
    if(stages[slug])assert.equal(stage,stages[slug]);
    const actions=proof.steps;
    for(const steps of [actions.slice(0,-1),[-1,...actions],[...actions,0],[Infinity],Array(2401).fill(0)])
      assert.equal(replay(slug,{seed,steps},time),null);
    if(time)assert.equal(replay(slug,proof,time-1),null);
  }
});
