import { randomUUID } from 'node:crypto';
import { currentVersions, type GameVersion } from './catalog';
import { database } from './database.mjs';
import { FormError,textField } from './forms';
import { rankingBoardFor } from './ranked-games';
import { selectWeek,weekStart,weekMillis } from './events.mjs';
import { boardRows } from './standings';
import type { Player } from './players';

type Shelf={id:string;title:string;description:string;kind:'topic'|'collection';palette:string;
  members:string[];position:number;visible:number;revision:string};
export const palettes={mint:'薄荷绿',iris:'鸢尾紫',sun:'杏子橙',sky:'晴空蓝'};
type Plan={slug:string;ruleset:string;revision:string};

function shelves(publicOnly=false) {
  const rows=database().prepare('SELECT * FROM editorial_shelves WHERE visible>=? ORDER BY position,id')
    .all(Number(publicOnly)) as unknown as (Omit<Shelf,'members'>&{members:string})[];
  return rows.map(row=>({...row,members:JSON.parse(row.members) as string[]}));
}

export function publicShelves<T extends {slug:string}>(games:T[]) {
  const bySlug=new Map(games.map(g=>[g.slug,g]));
  return shelves(true).flatMap(({id,title,description,kind,palette,members})=>{
    const items=members.flatMap(slug=>bySlug.get(slug)??[]);
    return items.length?[{id,title,description,kind,palette,items}]:[];
  });
}

function certified(v:GameVersion) {
  const board=!v.hidden && v.ranked_version && rankingBoardFor(v);
  return !!board && board.kind!=='casual';
}

export function currentEvent(now=Date.now()) {
  const available=currentVersions().filter(certified);
  const selected=selectWeek(database(),available,now);
  return selected && available.find(g=>g.slug===selected.slug);
}

export function weekly(player?:Player,now=Date.now()) {
  const start=weekStart(now);
  const game=currentEvent(now);
  if (!game) return null;
  const rows=boardRows(game,now,true,player?.id);
  const mine=rows.find(r=>r.player_id===player?.id);
  return {slug:game.slug,title:game.title,unit:game.score_unit,order:game.score_order,ruleset:game.ruleset,
    start,end:start+weekMillis,now,participants:rows[0]?.total??0,
    entries:rows.filter(row=>row.position<=10).map(row=>({name:row.nickname,score:row.score,rank:row.rank,
      publicId:row.public_id,isMine:row.player_id===player?.id})),
    mine:mine?{rank:mine.rank,score:mine.score}:null,nickname:player?.nickname??null};
}

export function editorialData() {
  const games=currentVersions();
  const event=weekly();
  const next=weekStart(Date.now())+weekMillis;
  const planned=database().prepare('SELECT slug,ruleset,revision FROM weekly_events WHERE starts_at=?').get(next) as Plan|undefined;
  return {shelves:shelves(),games:games.map(g=>({slug:g.slug,title:g.title,hidden:!!g.hidden,
    eligible:certified(g),ruleset:g.ruleset})),event,planned,next};
}

const stale=()=>new FormError('编排已变更，请刷新后重试。',409);
function schedule(form:FormData) {
  const db=database();
  const start=Number(textField(form,'start'));
  if (start!==weekStart(Date.now())+weekMillis) throw stale();
  const prev=db.prepare('SELECT revision FROM weekly_events WHERE starts_at=?').get(start);
  if ((prev?.revision??'')!==textField(form,'revision')) throw stale();
  const slug=textField(form,'slug');
  if (!slug) {
    db.prepare('DELETE FROM weekly_events WHERE starts_at=?').run(start);
    return;
  }
  const game=currentVersions().find(g=>g.slug===slug);
  if (!game || !certified(game)) throw new FormError('请选用已上架且接入认证榜的游戏。');
  db.prepare(`INSERT INTO weekly_events(starts_at,slug,ruleset,revision) VALUES(?,?,?,?)
    ON CONFLICT(starts_at) DO UPDATE SET slug=excluded.slug,ruleset=excluded.ruleset,revision=excluded.revision`)
    .run(start,slug,game.ruleset,randomUUID());
}

function edit(form:FormData) {
  const db=database();
  const id=textField(form,'id'),all=shelves(),old=all.find(row=>row.id===id);
  if (id && (!old||old.revision!==textField(form,'revision'))) throw stale();
  const kind=textField(form,'kind'),palette=textField(form,'palette');
  const title=textField(form,'title'),description=textField(form,'description');
  if (!['topic','collection'].includes(kind)||!Object.hasOwn(palettes,palette)||
    !title||title.length>30||!description||description.length>96) throw new FormError('请检查类型、配色、标题和简介。');
  const visible=Number(form.get('visible')==='yes');
  const picked=form.getAll('member');
  const published=new Map(currentVersions().map(v=>[v.slug,v]));
  if (picked.length>60 || new Set(picked).size!==picked.length || picked.some(s=>
    typeof s!=='string' || (!published.has(s)&&!old?.members.includes(s)))) {
    throw new FormError('每组最多 60 款游戏，请检查重复或未知游戏。');
  }
  if (visible && !picked.some(s=>typeof s==='string' && published.has(s) && !published.get(s)?.hidden)) {
    throw new FormError('公开展示至少需要一款已上架游戏，也可以暂存为草稿。');
  }
  const position=Number(textField(form,'position'));
  const others=all.filter(row=>row.id!==id);
  if (!Number.isInteger(position)||position<1||position>others.length+1) throw new FormError('请检查展示顺序。');
  const update=db.prepare('UPDATE editorial_shelves SET position=?,revision=? WHERE id=?');
  others.forEach((row,index)=>{
    const at=index+1>=position?index+2:index+1;
    if (row.position!==at) update.run(at,randomUUID(),row.id);
  });
  db.prepare(`INSERT INTO editorial_shelves(id,title,description,kind,palette,members,position,visible,revision)
    VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,description=excluded.description,
    kind=excluded.kind,palette=excluded.palette,members=excluded.members,position=excluded.position,
    visible=excluded.visible,revision=excluded.revision`).run(id||randomUUID(),title,description,kind,palette,
      JSON.stringify(picked),position,visible,randomUUID());
}

export function saveEditorial(form:FormData) {
  const db=database();
  db.exec('BEGIN IMMEDIATE');
  try {
    const action=textField(form,'action');
    if (action==='schedule') schedule(form);
    else if (action==='edit') edit(form);
    else throw new FormError('请选择编排操作。');
    db.exec('COMMIT');
  } catch(e) {db.exec('ROLLBACK');throw e;}
}
