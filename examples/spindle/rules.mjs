// Based on SPINDLE by Srikanth-AD (MIT). See LICENSE.txt.
export const width = 400;
export const height = 520;
export const duration = 60_000;
export const totalTicks = 1_200;
export const tickMillis = duration / totalTicks;
export const spoolX = width / 2;
export const spoolY = height * 0.43;
export const spoolRadius = 40;
export const threadLength = 300;
export const guideRadius = 75;

const threadAngle = Math.PI * 0.5 + 0.4;
const knotPatterns = [[0.26, 0.55, 0.76], [0.23, 0.41, 0.74, 0.88], [0.34, 0.57, 0.82]];

function knotsFor(roll) {
  return knotPatterns[roll % knotPatterns.length].map((fraction) => ({ fraction, hits: 0, touching: false }));
}

export function createRound() {
  return { tick: 0, score: 0, roll: 0, remaining: threadLength, angle: 0, pointer: null,
    slowTicks: 0, replaceAt: 0, knots: knotsFor(0) };
}

export function threadPoint(round, fraction) {
  const distance = spoolRadius + fraction * round.remaining * 0.7;
  const wave = 10 * Math.sin(fraction * Math.PI * 3 + round.tick * 0.15);
  return [
    spoolX + Math.cos(threadAngle) * distance + Math.cos(threadAngle + Math.PI / 2) * wave,
    spoolY + Math.sin(threadAngle) * distance + Math.sin(threadAngle + Math.PI / 2) * wave,
  ];
}

function pointerAngle([x, y]) {
  const distance = Math.hypot(x - spoolX, y - spoolY);
  return distance >= 30 && distance <= 145 ? Math.atan2(y - spoolY, x - spoolX) : null;
}

export function stepRound(round, pointer) {
  if (round.tick >= totalTicks) return null;
  round.tick++;
  const previous = round.pointer;
  round.pointer = pointer;
  round.slowTicks = Math.max(0, round.slowTicks - 1);
  if (round.replaceAt && round.tick >= round.replaceAt) {
    round.replaceAt = 0;
    round.knots = knotsFor(round.roll);
    round.remaining = threadLength;
  }
  if (round.replaceAt || !previous || !pointer) return null;

  const previousAngle = pointerAngle(previous);
  const currentAngle = pointerAngle(pointer);
  if (previousAngle === null || currentAngle === null) return null;
  const delta = currentAngle - previousAngle;
  const rotation = Math.atan2(Math.sin(delta), Math.cos(delta));
  const amount = Math.max(-0.65, Math.min(0.65, rotation)) * (round.slowTicks ? 6 : 12);
  if (!amount) return null;
  round.angle += rotation;

  const wound = Math.max(round.remaining - threadLength, Math.min(round.remaining, amount));
  round.remaining -= wound;
  round.score = Math.max(0, round.score + wound);
  if (round.remaining <= 0) {
    round.roll++;
    round.score += 50;
    round.replaceAt = round.tick + 12;
    return { type: 'complete' };
  }

  for (const knot of round.knots) {
    if (knot.hits >= 2) continue;
    const [x, y] = threadPoint(round, knot.fraction);
    const touching = Math.hypot(pointer[0] - x, pointer[1] - y) < 19;
    const entering = touching && !knot.touching;
    knot.touching = touching;
    if (!entering) continue;
    knot.hits++;
    if (knot.hits === 2) return { type: 'cleared', x, y };
    round.slowTicks = 40;
    return { type: 'knot', x, y };
  }
  return { type: wound > 0 ? 'wind' : 'unwind' };
}

export function replaySpindle(proof, elapsed) {
  if (!Number.isFinite(elapsed) || elapsed < duration || !Array.isArray(proof) || proof.length > totalTicks) return null;
  let previous = 0;
  for (const input of proof) {
    if (!Array.isArray(input) || (input.length !== 1 && input.length !== 3)) return null;
    const [tick, x, y] = input;
    if (!Number.isInteger(tick) || tick <= previous || tick > totalTicks) return null;
    if (input.length === 3 && (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x > width || y < 0 || y > height)) return null;
    previous = tick;
  }

  const round = createRound();
  let next = 0;
  let pointer = null;
  for (let tick = 1; tick <= totalTicks; tick++) {
    const input = proof[next];
    if (input?.[0] === tick) {
      pointer = input.length === 3 ? [input[1], input[2]] : null;
      next++;
    }
    stepRound(round, pointer);
  }
  return Math.round(round.score);
}
