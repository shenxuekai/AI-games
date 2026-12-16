export const weekMillis=7*86400000;

// Weeks start at midnight on Monday in Beijing, including the week spanning New Year.
export function weekStart(now) {
  const offset=8*3600000,day=86400000;
  return Math.floor((now+offset+day*3)/weekMillis)*weekMillis-day*3-offset;
}

/** @param {import('node:sqlite').DatabaseSync} db
 * @param {{slug:string,ruleset:string}[]} eligible
 * @param {number} now */
export function selectWeek(db,eligible,now) {
  if (!eligible.length) return null;
  const start=weekStart(now);
  const read=db.prepare('SELECT slug,ruleset,revision FROM weekly_events WHERE starts_at=?');
  const current=read.get(start);
  const valid=eligible.find(v=>v.slug===current?.slug && v.ruleset===current?.ruleset);
  if (valid) return valid;
  const last=read.get(start-weekMillis);
  const all=[...eligible].sort((a,b)=>a.slug.localeCompare(b.slug,'en'));
  const first=Math.floor((start+3*86400000+28800000)/weekMillis)%all.length;
  const pick=all[first].slug===last?.slug?all[(first+1)%all.length]:all[first];
  // Changes in the catalog do not reshuffle a running event. Only replace a lost board.
  db.prepare(`INSERT INTO weekly_events(starts_at,slug,ruleset,revision) VALUES(?,?,?,lower(hex(randomblob(16))))
    ON CONFLICT(starts_at) DO UPDATE SET slug=excluded.slug,ruleset=excluded.ruleset,revision=excluded.revision
    WHERE weekly_events.revision=?`).run(start,pick.slug,pick.ruleset,current?.revision??null);
  const saved=read.get(start);
  return eligible.find(v=>v.slug===saved?.slug && v.ruleset===saved?.ruleset)??null;
}

/** @param {import('node:sqlite').DatabaseSync} db */
export function debuts(db) {
  return db.prepare(`SELECT v.slug,min(v.published_at) AS at FROM game_versions v
    JOIN games g ON g.slug=v.slug LEFT JOIN game_operations o ON o.slug=g.slug
    WHERE g.current_version IS NOT NULL AND v.published_at IS NOT NULL AND coalesce(o.hidden,0)=0
    GROUP BY v.slug ORDER BY at DESC,v.slug`).all().map(row=>({slug:String(row.slug),at:Number(row.at)}));
}
