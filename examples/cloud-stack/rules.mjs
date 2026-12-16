export const field = 360;
export const landingTime = 240;
export const summit = 99;
const baseWidth = 164;

export function createTower() {
  return { left: (field - baseWidth) / 2, width: baseWidth, layers: 0, over: false };
}

// The cloud bounces between the same two edges on every screen.
export function position(tower, millis) {
  const span = field - tower.width;
  const speed = 136 + Math.min(196, tower.layers * 8);
  const phase = Math.round(millis * speed / 1000) % (2 * span);
  const x = Math.min(phase, 2 * span - phase);
  return tower.layers % 2 ? span - x : x;
}

export function drop(tower, millis) {
  const x = position(tower, millis);
  const offset = Math.abs(x - tower.left);
  const perfect = offset <= 5;
  if (tower.width - offset < 8 && !perfect) return { ...tower, over: true, missed: true };
  const width = perfect ? Math.min(baseWidth, tower.width + 8) : tower.width - offset;
  const left = perfect ? Math.max(0, Math.min(field - width, tower.left - (width - tower.width) / 2))
    : Math.max(x, tower.left);
  return { left, width, perfect, layers: tower.layers + 1, over: tower.layers + 1 === summit };
}

export function replayCloudStack(proof, elapsed) {
  if (!Array.isArray(proof) || proof.length > summit) return null;
  let tower = createTower();
  let time = 0;
  for (const millis of proof) {
    if (tower.over || !Number.isSafeInteger(millis) || millis < 0 || millis > 3_600_000) return null;
    time += millis + landingTime;
    if (time > elapsed) return null;
    tower = drop(tower, millis);
  }
  return tower.over ? tower.layers : null;
}
