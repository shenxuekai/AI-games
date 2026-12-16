import assert from 'node:assert/strict';
import test from 'node:test';
import { diskLevel,watchStorage } from '../src/server/storage-health.mjs';
test('磁盘同时检查容量和剩余比例，重复告警合并，恢复后通知',()=>{
  const gb=1024**3;
  for (const [free,total,level] of [[.15,200,'critical'],[4,50,'low'],[11,800,'critical'],[12,300,'low'],[12,100,'ok'],[0,0,'unknown']])
    assert.equal(diskLevel(free*gb,total*gb),level);
  const volume={label:'data',level:'ok'},log=[];
  const check=watchStorage(()=>({limit:5,volumes:[volume]}),line=>log.push(JSON.parse(line).event));
  for(const level of ['ok','low','low','critical','ok','ok']) {volume.level=level;check();}
  assert.deepEqual(log,['storage_warning','storage_warning','storage_recovered']);
});
