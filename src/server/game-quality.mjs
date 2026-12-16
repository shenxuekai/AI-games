import { beijingDay, dayStart } from './play-stats.mjs';
import { idleTimeoutMs, quickExitMs } from './visit-stats.mjs';

export const minimumSamples = 5;
export const prior = { stars: 3.5, kept: .8, time: .5, replay: .5, completed: .6, loaded: .95 };
export const weights = { stars: 30, likes: 8, kept: 20, time: 6, replay: 6, completed: 15, loaded: 15 };
export const engagementMs = 90_000;

// Five virtual observations shrink small samples toward a common baseline.
// A completed short game earns at least half the time component. No session can earn more than one.
function components(g) {
  const smooth = (sum, n, base) => (sum + base * 5) / (n + 5);
  return {
    stars: weights.stars * smooth(g.points, g.votes, prior.stars) / 5,
    likes: weights.likes * g.likes / (g.likes + 5),
    kept: weights.kept * smooth(g.exits - g.quick, g.exits, prior.kept),
    time: weights.time * smooth(g.engagement, g.played, prior.time),
    replay: weights.replay * (g.accounts>=minimumSamples ? smooth(g.repeaters,g.accounts,prior.replay) : prior.replay),
    completed: weights.completed * smooth(g.completed, g.started, prior.completed),
    loaded: weights.loaded * smooth(g.exits, g.exits + g.failed, prior.loaded),
  };
}

const sum = parts => Object.values(parts).reduce((total, n) => total+n, 0);
const empty = { accounts:0,repeaters:0,votes:0, points:0, likes:0, exits:0, quick:0, played:0, engagement:0, started:0, completed:0, failed:0 };
export const neutralScore = sum(components(empty));

function reason(g) {
  if (g.votes >= 3 && g.points / g.votes >= 4) return '玩家好评';
  if (g.completed >= 4 && g.completed / g.started >= .75) return '完成率高';
  if (g.likes >= 5) return '多人点赞';
  return '持续观察';
}

/** @param {import('node:sqlite').DatabaseSync} db */
export function qualityReport(db, now = Date.now()) {
  const from = dayStart(beijingDay(now) - 29);
  // One scan for all titles, aggregated before joining the votes or likes. No player identifiers.
  const rows = db.prepare(`
    WITH ended AS (
      SELECT v.slug, p.state, p.starts, p.finishes, p.visible_ms, p.playing_ms
      FROM play_visits p JOIN game_versions v ON v.id=p.version_id
      WHERE p.opened_at BETWEEN $from AND $now AND p.state!='loading'
        AND (p.closed=1 OR p.updated_at <= $idle)
    ), activity AS (
      SELECT slug, sum(state='failed') AS failed, sum(state!='failed') AS exits,
        sum(state!='failed' AND visible_ms<$quick AND finishes=0) AS quick,
        sum(playing_ms) AS duration, sum(starts>0 OR state='plain') AS played,
        sum(starts>0) AS started, sum(finishes>0) AS completed,
        sum(CASE WHEN starts>0 OR state='plain'
          THEN min(1.0,max(CASE WHEN finishes>0 THEN 0.5 ELSE 0 END,1.0*playing_ms/$cap))
          ELSE 0 END) AS engagement
      FROM ended GROUP BY slug
    ), by_player AS (
      SELECT game_slug,player_id,sum(plays) AS plays FROM game_play_hours
      WHERE hour BETWEEN $from AND $now AND player_id!='' GROUP BY game_slug,player_id
    ), repeats AS (
      SELECT game_slug,count(*) AS accounts,sum(plays>=2) AS repeaters FROM by_player GROUP BY game_slug
    ), votes AS (
      SELECT slug, count(*) AS votes, sum(stars) AS points, sum(content!='') AS comments
      FROM game_reviews WHERE hidden=0 GROUP BY slug
    ), likes AS (SELECT slug, count(*) AS n FROM game_likes GROUP BY slug)
    SELECT g.slug, v.title, coalesce(o.hidden,0) AS hidden, o.featured,
      a.exits, a.failed, a.quick, a.started, a.completed, a.duration, a.played, a.engagement,
      r.votes, r.points, r.comments, l.n AS likes, rp.accounts, rp.repeaters
    FROM games g JOIN game_versions v ON v.id=g.current_version
    LEFT JOIN game_operations o ON o.slug=g.slug
    LEFT JOIN repeats rp ON rp.game_slug=g.slug
    LEFT JOIN activity a ON a.slug=g.slug LEFT JOIN votes r ON r.slug=g.slug LEFT JOIN likes l ON l.slug=g.slug
    ORDER BY v.published_at DESC, g.slug
  `).all({ $from:from, $now:now, $idle:now-idleTimeoutMs, $quick:quickExitMs, $cap:engagementMs });
  return rows.map(row => {
    const g = {
      slug:String(row.slug), title:String(row.title), hidden:!!row.hidden, featured:Number(row.featured) || null,
      accounts:Number(row.accounts), repeaters:Number(row.repeaters),
      exits:Number(row.exits), failed:Number(row.failed), quick:Number(row.quick),
      started:Number(row.started), completed:Number(row.completed), played:Number(row.played),
      duration:Number(row.duration), engagement:Number(row.engagement), points:Number(row.points),
      votes:Number(row.votes), comments:Number(row.comments), likes:Number(row.likes),
    };
    const samples = g.exits + g.failed;
    const enough = samples >= minimumSamples;
    const parts = components(g);
    const score = enough ? Math.round(sum(parts)*10)/10 : null;
    const warnings = [];
    if (enough) {
      if (g.failed>=2 && g.failed/samples>=.15) warnings.push('检查加载失败');
      if (g.exits>=5 && g.quick/g.exits>=.4) warnings.push('关注开局体验');
      if (g.started>=5 && g.completed/g.started<.35) warnings.push('关注通关难度');
      if (g.accounts>=10 && g.repeaters/g.accounts<.15) warnings.push('复玩率偏低');
      if (g.votes>=3 && g.points/g.votes<3) warnings.push('查看低分评价');
      if (score!==null && score<55) warnings.push('质量分偏低');
    }
    const note = enough ? (warnings[0] ?? reason(g)) : '样本不足';
    const average = g.votes ? g.points/g.votes : null;
    const label = score !== null && score >= 70 && ['玩家好评','完成率高','多人点赞'].includes(note) ? note : '';
    return { ...g, parts, score, samples, average, note, label, warnings };
  });
}

// Preserve the supplied catalogue order for ties, including cold starts and manual fallback order.
export function recommendationWeight(score, similarity = 0) {
  return (score ?? neutralScore) + similarity;
}
