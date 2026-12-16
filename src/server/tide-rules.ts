const width = 5;
const goal = 19;
const shallows = new Set([0, 1, 2, 6, 7, 8, 10, 11, 13, 14, 16, 17, 18, 19]);
export function replayTide(moves: unknown) {
  if (!Array.isArray(moves) || !moves.length || moves.length > 2048 || !moves.every(Number.isSafeInteger)) return null;
  let position = 0;
  for (const next of moves) {
    if (position === goal || !shallows.has(next)) return null;
    const distance = Math.abs(next % width - position % width)
      + Math.abs(Math.floor(next / width) - Math.floor(position / width));
    if (distance !== 1) return null;
    position = next;
  }
  return position === goal ? moves.length : null;
}
