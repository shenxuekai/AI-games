import './app-env.mjs';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
import { database } from '../src/server/database.mjs';
import { season } from '../src/server/season.mjs';
import { digests } from '../src/shared/season-digests.mjs';
import { collection } from '../src/server/collection.mjs';
import { entries } from '../src/shared/collection-digests.mjs';
import { storeVersion,setPublished } from '../src/server/version-store.mjs';
import { holdDatabaseLock } from './backups.mjs';

if(process.argv.length>2)throw Error('请使用 npm run library:expand 安装内置游戏。');
const sha=data=>createHash('sha256').update(data).digest('hex');
const tide='d4edbf58d643758ddb4bfa1a83ab3956dea3a20aa2657df124317576b29c24ee';
const bundles=season.map(({fields})=>{
  const {slug}=fields;
  const name=slug+'.zip';
  const raw=readFileSync(new URL('../examples/season/'+name,import.meta.url));
  const expected=digests[slug];
  if(sha(raw)!==expected.archive)throw Error('压缩包校验失败 '+name);
  const files=unzipSync(raw);
  if(Object.keys(files).length!==Object.keys(expected.files).length ||
      Object.entries(files).some(([file,data])=>sha(data)!==expected.files[file]))throw Error('内容校验失败 '+name);
  const {'index.html':html,...assets}=files;
  return {fields,name,html,assets:Object.entries(assets)};
});
const lock=holdDatabaseLock('restore');
try {
  const db=database(),added=[],upgraded=[],skipped=[];
  if(!db.prepare('SELECT 1 FROM admin').get())throw Error('请先设置管理员口令。');
  db.exec('BEGIN IMMEDIATE');
  try {
    for(const {fields,name,html,assets} of bundles){
      const slug=fields.slug;
      const old=db.prepare(`SELECT v.*,r.version_id ranked,o.hidden FROM games g LEFT JOIN game_versions v ON g.current_version=v.id
        LEFT JOIN game_operations o ON o.slug=g.slug
        LEFT JOIN ranked_game_versions r ON r.version_id=v.id WHERE g.slug=?`).get(slug);
      // Never replace a third-party package, unpublished game, manually edited metadata or an existing edition.
      if(old){
        const expected=slug==='tide-beacon'?{
          title:'潮汐信标',category:'解谜',input_mode:'触屏 / 键盘',description:'沿着浅滩，把第一束光送到灯塔。',
          instructions:'点击相邻的浅滩，或使用方向键移动信标。抵达右下角的灯塔后结算步数，走得越少越好。'
        }:collection.find(g=>g.fields.slug===slug)?.fields;
        const allowed=!old.hidden&&expected&&Object.entries(expected).every(([key,val])=>old[key]===val)&&fields.ruleset==='v2'&&old.ranked&&old.ruleset==='v1'&&old.title===fields.title&&
          sha(new TextDecoder().decode(old.html).replaceAll('\r\n','\n'))===(slug==='tide-beacon'?tide:entries[slug])&&
          !db.prepare('SELECT 1 FROM game_versions WHERE slug=? AND (published_at IS NULL OR ruleset=?)').get(slug,fields.ruleset);
        if(!allowed){skipped.push(slug);continue;}
      }
      const id=storeVersion(db,fields,name,html,assets,true);
      setPublished(db,id,slug);
      (old?upgraded:added).push(slug);
    }
    db.exec('COMMIT');
    console.log('新增',added.length,'升级',upgraded.length,upgraded.join(' '),'跳过',skipped.length);
  } catch(error) {db.exec('ROLLBACK');throw error;}
  db.close();
}finally{lock.close();}
