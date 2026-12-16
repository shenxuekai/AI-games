import { games } from '../../examples/collection/games.mjs';
import { replay } from '../../examples/collection/rules.mjs';
import { entries, assets } from '../shared/collection-digests.mjs';

export const collection = games.map(g => ({
  fields: {
    slug: g.slug, title: g.title, input_mode: g.input, category: g.category, description: g.description,
    instructions: g.instructions, score_unit: g.unit, score_order: g.order, ruleset: 'v1',
  },
  ranked: {
    slug: g.slug,
    board: { title: g.column + '榜', column: g.column, unit: g.unit, scoreOrder: g.order, ruleset: 'v1' },
    entry: entries[g.slug], scripts: assets, exactFiles: true,
    replay: (proof, elapsed) => replay(g.slug, proof, elapsed),
  },
}));
