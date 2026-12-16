import { restoreEcho, echoGrowth } from '../../examples/originals/echo-express/progress.mjs';
import { restoreSea, seaGrowth } from '../../examples/originals/mist-voyage/progress.mjs';
import { tokenHash } from './auth-crypto';
import { database } from './database.mjs';
import { publishedGame, supportsSaves } from './catalog';
import { FormError } from './forms';
import type { Player } from './players';

export const maxSaveBytes = 48 * 1024;
type Growth = {summary:string; progress:number; total:number; achievements:string[]; unlocks:string[]; canResume:boolean};
type Row = {slug:string; revision:number; updated_at:number; payload:string; growth:string};

// A stable, opaque local namespace. A cookie, never this value, authenticates the player.
const ownerOf = (p:Player) => tokenHash('game-save/'+p.id);
function gameFor(slug:unknown, version:unknown) {
  if (typeof slug !== 'string' || !slug || slug.length>100) throw new FormError('缺少游戏标识。');
  const game=publishedGame(slug);
  if (!game || !supportsSaves(game)) throw new FormError('该游戏没有开启存档。',404);
  if (version!==game.id) throw new FormError('游戏版本已更新，请刷新后再同步。',412);
  return game;
}

function checkedPayload(slug:string, raw:unknown):{payload:string; growth:Growth} {
  if (!raw || typeof raw!=='object') throw new FormError('存档必须是 JSON 对象。');
  let payload:string;
  try { payload=JSON.stringify(raw); } catch { throw new FormError('存档格式无效。'); }
  if (Buffer.byteLength(payload)>maxSaveBytes) throw new FormError('单份存档最多 48 KiB。',413);
  if (slug==='echo-express') {
    const game=restoreEcho(raw);
    if (!game) throw new FormError('配送记录未通过路线校验。');
    return {payload:JSON.stringify(game),growth:echoGrowth(game)};
  }
  if (slug==='mist-voyage') {
    const game=restoreSea(raw);
    if (!game) throw new FormError('航程无法重放，请检查存档。');
    return {payload:JSON.stringify(game),growth:seaGrowth(game)};
  }
  if (Array.isArray(raw)) throw new FormError('请使用带版本的存档对象。');
  return {payload,growth:{summary:'进度已保存',progress:0,total:0,achievements:[],unlocks:[],canResume:true}};
}

function slot(player:Player,slug:string) {
  const row=database().prepare('SELECT * FROM game_saves WHERE player_id=? AND slug=?').get(player.id,slug) as Row|undefined;
  if(!row)return null;
  return {revision:row.revision,updated:row.updated_at,data:JSON.parse(row.payload),
    summary:(JSON.parse(row.growth) as Growth).summary};
}
export function readSave(player:Player|null|undefined,slug:unknown,version:unknown) {
  const game=gameFor(slug,version);
  return player?{owner:ownerOf(player),nickname:player.nickname,save:slot(player,game.slug)}:{owner:null,save:null};
}

export function writeSave(player:Player,body:Record<string,unknown>) {
  if(body.owner!==ownerOf(player))throw new FormError('账号已切换，请重新载入。',403);
  const {base,version}=body;
  if(typeof base!=='number'||!Number.isSafeInteger(base)||base<0)throw new FormError('存档版本无效。');
  const {slug}=gameFor(body.game,version);
  const {payload,growth}=checkedPayload(slug,body.data);
  if(Buffer.byteLength(payload)>maxSaveBytes)throw new FormError('规范化后的存档超出容量。',413);
  const db=database();
  // Serialize the revision check and the write across devices, including the first insert.
  db.exec('BEGIN IMMEDIATE');
  try {
    const current=slot(player,slug);
    if((current?.revision??0)!==base){
      db.exec('ROLLBACK');
      return {conflict:true,save:current};
    }
    const updated=Date.now();
    db.prepare(`INSERT INTO game_saves(player_id,slug,revision,updated_at,payload,growth)
        VALUES(?,?,?,?,?,?) ON CONFLICT(player_id,slug) DO UPDATE SET
        revision=excluded.revision,updated_at=excluded.updated_at,payload=excluded.payload,growth=excluded.growth`)
      .run(player.id,slug,base+1,updated,payload,JSON.stringify(growth));
    db.exec('COMMIT');
    return {conflict:false,revision:base+1,updated,summary:growth.summary};
  } catch(error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function progressFor(player:Player){
  const rows=database().prepare('SELECT slug,updated_at,growth FROM game_saves WHERE player_id=? ORDER BY updated_at DESC')
    .all(player.id) as Pick<Row,'slug'|'updated_at'|'growth'>[];
  return rows.flatMap(row=>{
    const game=publishedGame(row.slug);
    if(!game||!supportsSaves(game))return [];
    return [{slug:row.slug,title:game.title,updated:row.updated_at,...JSON.parse(row.growth) as Growth}];
  });
}
