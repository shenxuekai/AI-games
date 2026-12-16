// Based on METRONOME by Srikanth-AD (MIT). See LICENSE.txt.
export const duration = 60_000;
export const totalTicks = 3_600;
export const tickMillis = duration / totalTicks;

export function createRound() {
  return { tick: 0, angle: -1, direction: 1, swing: 0, tappedSwing: -1,
    bpm: 60, hits: 0, combo: 0, bestCombo: 0, score: 0 };
}

export function stepRound(round) {
  if (round.tick >= totalTicks) return false;
  const previous = round.angle;
  round.tick++;
  round.angle += round.direction * round.bpm / 1800;
  if (round.angle >= 1 || round.angle <= -1) {
    if (round.tappedSwing !== round.swing) round.combo = 0;
    round.angle = round.direction;
    round.direction *= -1;
    round.swing++;
  }
  return (previous < 0 && round.angle >= 0) || (previous > 0 && round.angle <= 0);
}

export function tapBeat(round) {
  if (round.tick >= totalTicks || round.tappedSwing === round.swing) return null;
  round.tappedSwing = round.swing;
  const distance = Math.abs(round.angle);
  if (distance >= 0.22) {
    round.combo = 0;
    return 'miss';
  }
  const perfect = distance < 0.08;
  round.score += perfect ? 100 * (1 + round.combo * 0.5) : 50 * (1 + round.combo * 0.25);
  round.combo++;
  round.hits++;
  round.bestCombo = Math.max(round.bestCombo, round.combo);
  if (round.hits % 8 === 0) round.bpm = Math.min(200, round.bpm + 10);
  return perfect ? 'perfect' : 'good';
}

export function replayMetronome(proof, elapsed) {
  if (!Number.isFinite(elapsed) || elapsed < duration || !Array.isArray(proof) || proof.length > totalTicks) return null;
  const round = createRound();
  for (const tick of proof) {
    if (!Number.isSafeInteger(tick) || tick < round.tick || tick >= totalTicks) return null;
    while (round.tick < tick) stepRound(round);
    if (!tapBeat(round)) return null;
  }
  return Math.floor(round.score);
}
