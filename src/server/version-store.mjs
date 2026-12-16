import { randomBytes, randomUUID } from 'node:crypto';

// Call within a write transaction. Callers must validate the package before marking it ranked.
export function storeVersion(db, fields, filename, html, files, ranked) {
  const id = randomUUID();
  db.prepare('INSERT OR IGNORE INTO games (slug) VALUES (?)').run(fields.slug);
  db.prepare(`
    INSERT INTO game_versions (
      id, slug, title, category, input_mode, description, instructions, score_unit,
      score_order, ruleset, filename, html, preview_token, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, fields.slug, fields.title, fields.category, fields.input_mode, fields.description,
    fields.instructions, fields.score_unit, fields.score_order, fields.ruleset,
    filename.slice(0, 200), html, randomBytes(32).toString('hex'), Date.now());
  if (ranked) db.prepare('INSERT INTO ranked_game_versions (version_id) VALUES (?)').run(id);
  const save = db.prepare('INSERT INTO game_version_files (version_id, path, body) VALUES (?, ?, ?)');
  for (const [path, body] of files) save.run(id, path, body);
  return id;
}

export function setPublished(db, id, slug) {
  db.prepare('UPDATE game_versions SET published_at = COALESCE(published_at, ?) WHERE id = ?')
    .run(Date.now(), id);
  db.prepare('UPDATE games SET current_version = ? WHERE slug = ?').run(id, slug);
}
