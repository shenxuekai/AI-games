import assert from 'node:assert/strict';
import test from 'node:test';
import { unzipSync,strFromU8 } from 'fflate';
import { definitionFor,defaults,replayBoard } from '../src/server/board-rules.mjs';
import { makeStudioKit } from '../src/server/studio-kit.mjs';
import { sdkSource } from '../src/shared/game-protocol.mjs';
import { packageReport } from '../src/server/package-report.mjs';

const definition=(mode,options={})=>definitionFor({mode,title:'测试',min:'0',max:'100',spec:defaults[mode],...options});

test('本机与自动模式不生成规则，休闲榜只接受范围内整数',()=>{
  assert.equal(definition('auto'),null);
  assert.equal(definition('local'),null);
  for(const options of [{min:'-1'},{min:'101'},{max:'4.5'},{max:'9007199254740992'},{title:''}]) {
    assert.throws(()=>definition('casual',options));
  }
  const casual=definition('casual',{min:'2',max:'8'});
  for(const value of [null,undefined,NaN,'2',1,4.5,9]) assert.equal(replayBoard(casual,[],value),null);
  for(const value of [2,8]) assert.equal(replayBoard(casual,null,value),value);
});
test('顺序点击由目标数和操作序列复算',()=>{
  const rule=definition('sequence');
  assert.equal(replayBoard(rule,{moves:[1,2,3,4,5,6]}),6);
  for(const moves of [[2,1,3,4,5,6],[1,2,3],[1,2,3,4,5,6,7]]) assert.equal(replayBoard(rule,moves),null);
});
test('地图检查可达性和步数，拒绝跨行、穿墙、跳格、提前结束和终点后继续',()=>{
  const rule=definition('path');
  assert.equal(replayBoard(rule,[1,2,6,7,11]),5);
  for(const moves of [[1,2,3,7,11],[1,2,6,7,8,9,10,11],[1,2,6,7,11,7,11],[1,2],[11],[-1],[1,2,6,'7',11]]) {
    assert.equal(replayBoard(rule,{moves}),null);
  }
  for (const spec of ['S#G','S....','S.\n.G.','SSG','S?G']) assert.throws(()=>definition('path',{spec}));
  assert.throws(()=>definition('path',{max:'4'}));
});
test('翻牌配对按固定布局，记录失误轮次，不信任上传的布局或分数',()=>{
  const rule=definition('pairs');
  assert.equal(replayBoard(rule,{moves:[0,1,0,3,1,5,2,4]},1),4);
  for(const moves of [[0,0,1,1],[0,3],[0,3,0,3,1,5,2,4],[0,3,1,5,2,4,1],[0,1,2,3,4,5]]) {
    assert.equal(replayBoard(rule,{cards:[1,1,2,2,3,3],moves}),null);
  }
  assert.throws(()=>definition('pairs',{spec:'1 2 1 3'}));
});
test('工具包包含可运行示例、SDK、提示词、说明，静态检查处理相对路径及循环引用',()=>{
  const kit=unzipSync(makeStudioKit());
  assert.equal(strFromU8(kit['youzuoji.js']),sdkSource);
  for (const [mode,moves,score] of [['sequence',[1,2,3,4,5,6],6],['path',[1,2,6,7,11],5],['pairs',[0,3,1,5,2,4],3]]) {
    assert.equal(replayBoard(definition(mode),moves),score);
    assert.ok(strFromU8(kit['README.txt']).includes(JSON.stringify(moves)));
  }
  for(const name of ['prompt.txt','README.txt','sequence.html','pairs.html','path.html']) assert.ok(kit[name]?.length);
  const files=new Map([['css/theme.css',Buffer.from('body{background:url(../bg.png)}')],
    ['js/start.js',Buffer.from("import './start.js'; import './miss.js'")],['bg.png',Buffer.from('abc')]]);
  const info=packageReport('<link href="css/theme.css"><script src="js/start.js"></script><img src="https://demo.example/img">',files);
  assert.deepEqual(info.missing,['js/miss.js']);
  assert.deepEqual(info.external,['demo.example']);
  assert.equal(info.viewport,false);
});
