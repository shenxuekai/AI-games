import { database } from './database.mjs';
import { tokenHash } from './auth-crypto';
import { weekStart } from './events.mjs';
export { weekStart } from './events.mjs';

export const boardSize = 10;
type Board={slug:string;ruleset:string;score_order:string};
type Standing = {
  player_id:string;nickname:string;public_id:string|null;score:number;accepted_at:number;
  position:number;rank:number;round_hash:string;revision:string;total:number;
};

// Rank before applying the search and pagination filters. Equal scores share one rank.
function ranking(game:Board) {
  const order=game.score_order==='desc'?'DESC':'ASC';
  return `WITH attempts AS (
    SELECT s.*, row_number() OVER (
      PARTITION BY s.player_id ORDER BY s.score ${order}, s.accepted_at, s.round_hash
    ) AS attempt
    FROM valid_scores s JOIN ranked_rounds t ON t.token_hash=s.round_hash
    JOIN game_versions v ON v.id=t.version_id
    WHERE v.slug=$slug AND v.ruleset=$ruleset AND s.accepted_at BETWEEN $from AND $now
  ), ranked AS (
    SELECT player_id,score,accepted_at,round_hash,count(*) OVER () AS total,
      rank() OVER (ORDER BY score ${order}) AS rank,
      row_number() OVER (ORDER BY score ${order},accepted_at,player_id) AS position
    FROM attempts WHERE attempt=1
  )`;
}

export function boardRows(game:Board,now:number,week:boolean,playerId?:string) {
  return database().prepare(`${ranking(game)}
    SELECT r.*,p.nickname,coalesce(d.revision,'') AS revision,
      CASE WHEN coalesce(s.disabled,0)=0 THEN c.public_id END AS public_id
    FROM ranked r JOIN players p ON p.id=r.player_id
    LEFT JOIN score_decisions d ON d.round_hash=r.round_hash
    LEFT JOIN player_profiles c ON c.player_id=p.id
    LEFT JOIN player_status s ON s.player_id=p.id
    WHERE r.position<=$size OR r.player_id=$player ORDER BY r.position
  `).all({$slug:game.slug,$ruleset:game.ruleset,$from:week?weekStart(now):0,$now:now,
    $size:boardSize,$player:playerId??null}) as unknown as Standing[];
}

// Public references identify one displayed result without revealing its ticket hash.
export function reportKey(row:Standing) {
  return tokenHash('score/'+row.round_hash+'/'+row.revision);
}

export function paginate(total:number,requested:number,size=15) {
  const pages=Math.max(1,Math.ceil(total/size));
  const page=Number.isSafeInteger(requested)?Math.min(pages,Math.max(1,requested)):1;
  return {total,pages,page,offset:(page-1)*size};
}

type ScoreRow = {
  rank:number|null;player_id:string;nickname:string;round_hash:string;score:number;accepted_at:number;
  withdrawn:number;revision:string;title:string;slug:string;ruleset:string;unit:string;casual:number;
};
type BoardChoice = Board & {title:string;unit:string;casual:number;current:number};
export function scoreDirectory(f:{slug:string;ruleset:string;period:string;q:string;player:string;page:number}) {
  const db=database();
  const boards=db.prepare(`
    WITH options AS (
      SELECT v.slug,v.title,v.ruleset,v.score_unit AS unit,v.score_order,
        coalesce(json_extract(b.definition,'$.kind')='casual',0) AS casual,
        coalesce(v.id=g.current_version AND coalesce(o.hidden,0)=0,0) AS current,
        row_number() OVER (PARTITION BY v.slug,v.ruleset ORDER BY v.id=g.current_version DESC,v.published_at DESC,v.id) AS seq
      FROM ranked_game_versions a JOIN game_versions v ON v.id=a.version_id JOIN games g ON g.slug=v.slug
      LEFT JOIN game_operations o ON o.slug=g.slug LEFT JOIN board_definitions b ON b.version_id=v.id
      WHERE v.published_at IS NOT NULL OR EXISTS(
        SELECT 1 FROM ranked_rounds t JOIN ranked_scores x ON x.round_hash=t.token_hash WHERE t.version_id=v.id)
    ) SELECT * FROM options WHERE seq=1 ORDER BY current DESC,title,slug,ruleset
  `).all() as unknown as BoardChoice[];
  const period=['overall','week','history','withdrawn'].includes(f.period)?f.period:'overall';
  const standings=period==='overall'||period==='week';
  const selected=boards.find(b=>b.slug===f.slug && (!f.ruleset||b.ruleset===f.ruleset))
    ?? (standings?boards[0]:undefined);
  const player=db.prepare('SELECT nickname FROM players WHERE id=?').get(f.player);
  const params={
    $slug:selected?.slug??'', $ruleset:selected?.ruleset??'', $q:f.q.normalize('NFKC').toLowerCase(),
    $player:f.player,$from:period==='week'?weekStart(Date.now()):0,$now:Date.now()
  };
  const prefix=standings && selected ? ranking(selected) : '';
  const from=prefix?'ranked':'ranked_scores';
  const where=` FROM ${from} s JOIN players p ON p.id=s.player_id
    JOIN ranked_rounds t ON t.token_hash=s.round_hash JOIN game_versions v ON v.id=t.version_id
    LEFT JOIN board_definitions b ON b.version_id=v.id LEFT JOIN score_decisions d ON d.round_hash=s.round_hash
    WHERE instr(p.login_name,$q)>0 AND ($player='' OR p.id=$player)
      ${prefix?'':"AND ($slug='' OR (v.slug=$slug AND v.ruleset=$ruleset)) AND s.accepted_at BETWEEN $from AND $now"}
      ${period==='withdrawn'?' AND d.withdrawn=1':''}`;
  const total=Number(db.prepare(prefix+' SELECT count(*) AS n'+where).get(params)!.n);
  const paging=paginate(total,f.page);
  const items=db.prepare(`${prefix}
    SELECT ${prefix?'s.rank':'NULL AS rank'},s.player_id,p.nickname,s.round_hash,s.score,s.accepted_at,
      coalesce(d.withdrawn,0) AS withdrawn,coalesce(d.revision,'') AS revision,
      v.title,v.slug,v.ruleset,v.score_unit AS unit,coalesce(json_extract(b.definition,'$.kind')='casual',0) AS casual
    ${where} ORDER BY ${prefix?'s.position':'s.accepted_at DESC,s.round_hash'} LIMIT 15 OFFSET $offset
  `).all({...params,$offset:paging.offset}) as unknown as ScoreRow[];
  return {...paging,boards,selected,items,period,standings,playerName:String(player?.nickname??'')};
}
