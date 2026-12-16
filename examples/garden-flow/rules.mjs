// Each branch starts at a cell of the existing network and ends in a flower.
const plans = [
  {
    size: 4, name: '晨露',
    paths: [[4, 5, 6, 2, 3, 7], [5, 9, 8, 12, 13]],
    twists: [3, 0, 3, 1, 2, 0, 3],
  },
  {
    size: 5, name: '暖阳',
    paths: [[10, 11, 6, 7, 12, 13, 14, 9, 4], [6, 5, 0, 1], [12, 17, 16, 21, 20], [17, 18, 23, 24]],
    twists: [2, 3, 1, 0, 1, 3, 1, 3, 1, 2, 0, 1, 3, 2],
  },
  {
    size: 6, name: '繁花',
    paths: [[12, 13, 7, 8, 14, 15, 9, 3, 4, 10, 11, 5], [7, 6, 0, 1], [14, 20, 19, 18, 24, 25, 31],
      [20, 21, 27, 28, 29, 35], [21, 22, 16, 17, 23], [27, 26, 32, 33]],
    twists: [3, 0, 1, 2, 0, 3, 2, 1, 3, 0, 1, 2, 3, 3, 0, 1, 3, 1, 0, 1, 3, 1, 2, 1, 0, 3],
  },
];

export const totalGardens = plans.length;

// Pipe openings have bits 1, 2, 4, 8 clockwise from north.
export function rotate(mask) {
  return ((mask << 1) & 15) | (mask >> 3);
}

export function createGarden(level) {
  const { size, name, paths, twists } = plans[level];
  const tiles = Array(size * size).fill(0);
  const source = paths[0][0];
  const flowers = paths.map(path => path.at(-1));
  for (const path of paths) {
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i];
      const direction = [-size, 1, size, -1].indexOf(b - a);
      tiles[a] |= 1 << direction;
      tiles[b] |= 1 << ((direction + 2) % 4);
    }
  }
  const pipes = [];
  for (let i = 0; i < tiles.length; i++) {
    if (!tiles[i] || i === source || flowers.includes(i)) continue;
    const turns = twists[pipes.length];
    for (let t = 0; t < turns; t++) tiles[i] = rotate(tiles[i]);
    pipes.push(i);
  }
  return { size, name, source, flowers, tiles, pipes };
}

export function flow({ size, source, tiles, flowers }) {
  const wet = new Set([source]);
  for (const i of wet) {
    const column = i % size;
    const neighbors = [i - size, column < size - 1 ? i + 1 : -1, i + size, column > 0 ? i - 1 : -1];
    neighbors.forEach((next, d) => {
      if ((tiles[i] & (1 << d)) && (tiles[next] & (1 << ((d + 2) % 4)))) wet.add(next);
    });
  }
  const count = flowers.filter(i => wet.has(i)).length;
  return { wet, count, complete: count === flowers.length };
}

export function replayGardenFlow(proof) {
  if (!Array.isArray(proof) || !proof.length || proof.length > 2048) return null;
  let level = 0;
  let garden = createGarden(level);
  for (const [index, cell] of proof.entries()) {
    if (!garden.pipes.includes(cell)) return null;
    garden.tiles[cell] = rotate(garden.tiles[cell]);
    if (flow(garden).complete) {
      if (++level === totalGardens) return index === proof.length - 1 ? proof.length : null;
      garden = createGarden(level);
    }
  }
  return null;
}
