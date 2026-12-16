// Based on FIREFLY by Srikanth-AD (MIT). See LICENSE.txt for attribution.
// The player and the score verifier use the same fixed-step game rules.
export const width = 400;
export const height = 460;
export const duration = 60_000;
export const totalTicks = 3_600;
export const tickMillis = duration / totalTicks;

const initialFireflies = 8;
const minSpawnInterval = 20;
const maxCaptures = initialFireflies + Math.ceil(totalTicks / minSpawnInterval);
export const fireflyTypes = [
  { color: '#ffcc00', glow: 'rgba(255,200,0,', points: 10 },
  { color: '#00ff88', glow: 'rgba(0,255,130,', points: 20 },
  { color: '#4488ff', glow: 'rgba(60,130,255,', points: 30 },
  { color: '#ff66ff', glow: 'rgba(255,100,255,', points: 50 },
];

function random(round) {
  let seed = round.seed;
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  round.seed = seed >>> 0;
  return round.seed / 2 ** 32;
}

function spawnFirefly(round) {
  const type = fireflyTypes[Math.floor(random(round) * fireflyTypes.length)];
  round.fireflies.push({
    ...type,
    x: random(round) * width * 0.8 + width * 0.1,
    y: random(round) * height * 0.5 + height * 0.1,
    vx: (random(round) - 0.5) * 1.5,
    vy: random(round) - 0.5,
    pulse: random(round) * Math.PI * 2,
    pulseSpeed: 0.03 + random(round) * 0.02,
    size: 4 + random(round) * 2,
    fleeTicks: 0,
    bobPhase: random(round) * Math.PI * 2,
  });
}

export function createRound() {
  const round = {
    seed: 0x4f1a51d3,
    tick: 0,
    score: 0,
    totalCaught: 0,
    fireflies: [],
    spawnTicks: 0,
    owl: { active: false, x: -50, y: height * 0.3, timer: 200, flap: 0, target: null },
  };
  for (let i = 0; i < initialFireflies; i++) spawnFirefly(round);
  return round;
}

export function captureFirefly(round, x, y) {
  if (round.tick >= totalTicks) return null;
  const { fireflies } = round;
  for (let i = fireflies.length - 1; i >= 0; i--) {
    const fly = fireflies[i];
    if ((fly.x - x) ** 2 + (fly.y - y) ** 2 >= 30 ** 2) continue;
    fireflies.splice(i, 1);
    round.score += fly.points;
    round.totalCaught++;
    for (const other of fireflies) {
      const dx = other.x - x;
      const dy = other.y - y;
      const distance = Math.hypot(dx, dy);
      if (distance >= 80) continue;
      other.fleeTicks = 30;
      if (distance > 0) {
        other.vx += dx / distance * 3;
        other.vy += dy / distance * 3;
      }
    }
    return fly;
  }
  return null;
}

function moveFirefly(round, fly) {
  fly.pulse += fly.pulseSpeed;
  fly.bobPhase += 0.02;
  if (fly.fleeTicks > 0) {
    fly.fleeTicks--;
    if (fly.fleeTicks === 0) {
      fly.vx *= 0.3;
      fly.vy *= 0.3;
    }
  } else {
    fly.vx += (random(round) - 0.5) * 0.1;
    fly.vy += (random(round) - 0.5) * 0.08 + Math.sin(fly.bobPhase) * 0.02;
  }

  fly.vx *= 0.99;
  fly.vy *= 0.99;
  fly.x += fly.vx;
  fly.y += fly.vy;
  if (fly.x < 20 || fly.x > width - 20) {
    fly.x = Math.max(20, Math.min(width - 20, fly.x));
    fly.vx = fly.x === 20 ? Math.abs(fly.vx) : -Math.abs(fly.vx);
  }
  if (fly.y < 30 || fly.y > height - 130) {
    fly.y = Math.max(30, Math.min(height - 130, fly.y));
    fly.vy = fly.y === 30 ? Math.abs(fly.vy) : -Math.abs(fly.vy);
  }
  const speed = Math.hypot(fly.vx, fly.vy);
  if (speed > 3) {
    fly.vx *= 3 / speed;
    fly.vy *= 3 / speed;
  }
}

function moveOwl(round) {
  const { owl, fireflies } = round;
  owl.timer--;
  if (!owl.active) {
    if (owl.timer > 0 || fireflies.length <= 2) return null;
    owl.active = true;
    owl.x = random(round) > 0.5 ? width + 40 : -40;
    owl.y = height * 0.15 + random(round) * height * 0.2;
    owl.target = fireflies[Math.floor(random(round) * fireflies.length)];
    return { type: 'owl-arrived' };
  }

  owl.flap += 0.15;
  let caught = null;
  const index = fireflies.indexOf(owl.target);
  if (index >= 0) {
    const fly = fireflies[index];
    const dx = fly.x - owl.x;
    const dy = fly.y - owl.y;
    const distance = Math.hypot(dx, dy);
    if (distance > 5) {
      owl.x += dx / distance * 3;
      owl.y += dy / distance * 3;
    }
    if (distance < 20) {
      fireflies.splice(index, 1);
      owl.target = null;
      caught = { type: 'owl-caught', x: fly.x, y: fly.y };
    }
  } else {
    owl.x += owl.x < width / 2 ? -3 : 3;
    owl.y--;
  }
  if (owl.x < -60 || owl.x > width + 60 || owl.y < -60) {
    owl.active = false;
    owl.timer = Math.max(100, 300 - (totalTicks - round.tick) / 30);
  }
  return caught;
}

export function stepRound(round) {
  if (round.tick >= totalTicks) return null;
  round.tick++;
  if (--round.spawnTicks <= 0 && round.fireflies.length < 10) {
    spawnFirefly(round);
    round.spawnTicks = Math.max(minSpawnInterval, 60 - round.totalCaught * 0.5);
  }
  for (const fly of round.fireflies) moveFirefly(round, fly);
  return moveOwl(round);
}

export function replayFirefly(proof, elapsed) {
  if (!Number.isFinite(elapsed) || elapsed < duration || !Array.isArray(proof) || proof.length > maxCaptures) return null;
  const round = createRound();
  for (const tap of proof) {
    if (!Array.isArray(tap) || tap.length !== 3) return null;
    const [tick, x, y] = tap;
    if (![tick, x, y].every(Number.isSafeInteger) || tick < round.tick || tick >= totalTicks
      || x < 0 || x > width || y < 0 || y > height) return null;
    while (round.tick < tick) stepRound(round);
    if (!captureFirefly(round, x, y)) return null;
  }
  return round.score;
}
