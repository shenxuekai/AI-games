import { database } from './database.mjs';
import { beijingDay, dayStart } from './play-stats.mjs';
import type { Player } from './players';

export function preferences(player:Player, now=Date.now()) {
  // Guest starts can be attributed only when later accepted on an account.
  const signals=database().prepare(`
    WITH activity AS (
      SELECT game_slug AS slug,plays AS n FROM game_play_hours WHERE player_id=$id AND hour BETWEEN $from AND $now
      UNION ALL
      SELECT v.slug,1 FROM ranked_scores s JOIN ranked_rounds r ON s.round_hash=r.token_hash
      JOIN game_versions v ON r.version_id=v.id
      WHERE r.player_id IS NULL AND s.player_id=$id AND s.accepted_at BETWEEN $from AND $now
    ), plays AS (SELECT slug,sum(n) AS n FROM activity GROUP BY slug)
    SELECT g.slug,coalesce(p.n,0) AS plays,coalesce(r.stars,0) AS stars,l.player_id IS NOT NULL AS liked
    FROM games g LEFT JOIN game_operations o ON g.slug=o.slug LEFT JOIN plays p ON p.slug=g.slug
    LEFT JOIN game_reviews r ON r.slug=g.slug AND r.player_id=$id AND r.hidden=0
    LEFT JOIN game_likes l ON l.slug=g.slug AND l.player_id=$id
    WHERE g.current_version IS NOT NULL AND coalesce(o.hidden,0)=0
      AND (p.n>0 OR l.player_id IS NOT NULL OR r.stars IS NOT NULL)
  `).all({$id:player.id,$now:now,$from:dayStart(beijingDay(now)-29)}) as unknown as
    {slug:string; plays:number; stars:number; liked:number}[];
  return {nickname:player.nickname, signals};
}
