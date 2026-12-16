import { createHash } from 'node:crypto';
import { database } from './database.mjs';
import { validateDescription, versionFieldsFrom } from './catalog';
import { FormError, textField } from './forms';

function write(work: () => void) {
  const db = database();
  db.exec('BEGIN IMMEDIATE');
  try {
    work();
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function requireCurrent(slug: string, version: string) {
  if (!database().prepare('SELECT 1 FROM games WHERE slug = ? AND current_version = ?').get(slug, version)) {
    throw new FormError('当前版本已变更，请刷新游戏列表。', 409);
  }
}

export function changeVisibility(form: FormData) {
  const slug = textField(form, 'slug');
  const visibility = textField(form, 'visibility');
  if (!['show', 'hide'].includes(visibility)) throw new FormError('无效的上架状态。');
  write(() => {
    requireCurrent(slug, textField(form, 'version'));
    database().prepare(`
      INSERT INTO game_operations (slug, hidden) VALUES (?, ?)
      ON CONFLICT (slug) DO UPDATE SET hidden = excluded.hidden,
        featured = CASE WHEN excluded.hidden = 1 THEN NULL ELSE featured END
    `).run(slug, Number(visibility === 'hide'));
  });
}

export function setFeatured(form: FormData) {
  const slugs = form.getAll('featured');
  if (slugs.length !== 3 || slugs.some(s => typeof s !== 'string')) throw new FormError('推荐位格式无效。');
  const selected = (slugs as string[]).filter(Boolean);
  if (new Set(selected).size !== selected.length) throw new FormError('同一款游戏只能推荐一次。');
  write(() => {
    const db = database();
    db.exec('UPDATE game_operations SET featured = NULL WHERE featured IS NOT NULL');
    const assign = db.prepare(`
      INSERT INTO game_operations (slug, featured)
      SELECT g.slug, ? FROM games g LEFT JOIN game_operations o ON o.slug = g.slug
      WHERE g.slug = ? AND g.current_version IS NOT NULL AND coalesce(o.hidden, 0) = 0
      ON CONFLICT (slug) DO UPDATE SET featured = excluded.featured
    `);
    (slugs as string[]).forEach((slug, index) => {
      if (slug && !assign.run(index + 1, slug).changes) throw new FormError('只能推荐已上架的游戏。');
    });
  });
}

export function editGame(form: FormData, cover?: Buffer) {
  const fields = versionFieldsFrom(form);
  validateDescription(fields);
  const { title, slug, category, input_mode, description, instructions } = fields;
  const version = textField(form, 'version');
  write(() => {
    requireCurrent(slug, version);
    const db = database();
    db.prepare(`
      UPDATE game_versions SET title = ?, category = ?, input_mode = ?, description = ?, instructions = ?
      WHERE id = ?
    `).run(title, category, input_mode, description, instructions, version);
    if (cover) {
      const digest = createHash('sha256').update(cover).digest('hex').slice(0, 20);
      db.prepare(`
        INSERT INTO game_covers (slug, digest, webp) VALUES (?, ?, ?)
        ON CONFLICT (slug) DO UPDATE SET digest = excluded.digest, webp = excluded.webp
      `).run(slug, digest, cover);
    } else if (textField(form, 'remove') === 'yes') {
      db.prepare('DELETE FROM game_covers WHERE slug = ?').run(slug);
    }
  });
}
