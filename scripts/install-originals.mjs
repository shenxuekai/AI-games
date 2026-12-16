import './app-env.mjs';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {unzipSync} from 'fflate';
import {holdDatabaseLock} from './backups.mjs';
import {database} from '../src/server/database.mjs';
import {storeVersion,setPublished} from '../src/server/version-store.mjs';
import {originals} from '../src/server/originals.mjs';
import {originalV1} from '../src/shared/original-v1.mjs';
import {digests} from '../src/shared/original-digests.mjs';

if(process.argv.length>2)throw Error('请使用 npm run originals:install。');
const sha=data=>createHash('sha256').update(data).digest('hex');
const packages=originals.map(({fields})=>{
  const name=fields.slug+'.zip', expected=digests[fields.slug];
  const raw=readFileSync(new URL('../examples/originals/'+name,import.meta.url));
  if(sha(raw)!==expected.archive)throw Error('文件指纹不匹配 '+name);
  const files=unzipSync(raw);
  if(Object.keys(files).length!==Object.keys(expected.files).length||
     Object.entries(files).some(([path,data])=>expected.files[path]!==sha(data)))throw Error('资源校验失败 '+name);
  const {'index.html':html,...assets}=files;
  return {fields,name,html,assets:Object.entries(assets)};
});
const oldInstructions={
  'echo-express':'点击地面、用方向键或 WASD 移动。先站上字母踏板，按空格或「留影」让分身重复路线。让所有踏板保持点亮，收齐金色包裹后抵达绿旗。每次倒带从起点重走，分身在路线终点停留。五章 60 关按通关数、总分身数、总用时依次排名。每关保存最佳路线，进度留在当前浏览器。',
  'mist-voyage':'在市场买进特产，点击相连港口查看风向、耗时和预估售价，抵港卖货或交付订单。在船坞修船、改装、换船并招募船员。前往风笛港、澄海、北极星修建灯塔。超过第 64 天自动清算，第 20 天起可在白帆湾提前结算。按资产、探索、声望灯塔与船队积分之和排名。进度保存在本机。'
};
function upgradeable(db,fields,old){
  const {slug}=fields;
  if(!old.ranked||old.hidden||old.source||old.ruleset!=='v1'||old.instructions!==oldInstructions[slug])return false;
  if(['title','description','category','input_mode','score_unit','score_order'].some(k=>old[k]!==fields[k]))return false;
  if(db.prepare('SELECT 1 FROM game_versions WHERE slug=? AND published_at IS NULL').get(slug))return false;
  const expected=originalV1[slug].files;
  const assets=db.prepare('SELECT path,body FROM game_version_files WHERE version_id=?').all(old.id);
  return sha(old.html)===expected['index.html']&&assets.length===Object.keys(expected).length-1
    &&assets.every(f=>expected[f.path]===sha(f.body));
}
const lock=holdDatabaseLock('restore');
try{
  const db=database(),added=[],upgraded=[];
  if(!db.prepare('SELECT 1 FROM admin').get())throw Error('请先设置管理员口令。');
  db.exec('BEGIN IMMEDIATE');
  try{
    for(const {fields,name,html,assets} of packages){
      const old=db.prepare(`SELECT v.*,o.hidden,r.version_id ranked,s.version_id source
        FROM games g LEFT JOIN game_versions v ON v.id=g.current_version
        LEFT JOIN game_operations o ON o.slug=g.slug LEFT JOIN ranked_game_versions r ON r.version_id=v.id
        LEFT JOIN game_version_sources s ON s.version_id=v.id WHERE g.slug=?`).get(fields.slug);
      if(old&&!upgradeable(db,fields,old))continue;
      const id=storeVersion(db,fields,name,html,assets,true);
      setPublished(db,id,fields.slug);
      (old?upgraded:added).push(fields.title);
    }
    db.exec('COMMIT');
    console.log('新增',added.length,added.join('、'),'升级',upgraded.length,upgraded.join('、'),'跳过',packages.length-added.length-upgraded.length);
  }catch(error){db.exec('ROLLBACK');throw error;}
  db.close();
}finally{lock.close();}
