import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { captureFirefly, createRound, duration, replayFirefly, stepRound, totalTicks } from '../examples/firefly/rules.mjs';
import { createRound as metronomeRound, duration as metronomeDuration, replayMetronome, stepRound as stepMetronome, tapBeat } from '../examples/metronome/rules.mjs';
import { createRound as spindleRound, duration as spindleDuration, replaySpindle, spoolX, spoolY, stepRound as stepSpindle } from '../examples/spindle/rules.mjs';
import { courierDuration, courierRoute } from '../src/server/courier-rules.ts';
import { createTower, drop, landingTime, replayCloudStack, summit } from '../examples/cloud-stack/rules.mjs';
import { replayGardenFlow } from '../examples/garden-flow/rules.mjs';
import { gardenSolution } from './garden-solution.mjs';

test('cloud tower checks alignment, trimming, misses, elapsed time and the summit', () => {
  const tower = createTower();
  const perfect = drop(tower, 720);
  assert.ok(perfect.perfect);
  assert.equal(perfect.width, tower.width);
  assert.ok(drop(perfect, 640).width < perfect.width);
  assert.equal(replayCloudStack([0, 0], landingTime * 2), 1);
  assert.equal(replayCloudStack([0, 0], landingTime * 2 - 1), null);
  for (const invalid of [[], [0], [0, 0, 0], [-1], [1.5], ['0'], null]) {
    assert.equal(replayCloudStack(invalid, 60_000), null);
  }
  const centered = Array.from({ length: summit }, (_, i) => Math.round(98_000 / (136 + Math.min(196, 8 * i))));
  assert.equal(replayCloudStack(centered, 120_000), summit);
});

test('garden rotation count requires all three gardens without touching fixed tiles or playing past completion', () => {
  const solution = gardenSolution.flat();
  assert.equal(replayGardenFlow(solution), 65);
  assert.equal(replayGardenFlow([2, 2, 2, 2, ...solution]), 69);
  assert.equal(replayGardenFlow(solution.slice(0, -1)), null);
  assert.equal(replayGardenFlow([...solution, 2]), null);
  for (const tile of [0, 4, 7, -1, 16, '5', null]) {
    assert.equal(replayGardenFlow([tile, ...solution]), null);
  }
});

function source(path) {
  return readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
}

test('delivery stops and the round duration match the published game', () => {
  const game = source('../examples/bend-courier/game.js');
  const route = game.match(/const route = (\[[\d, ]+\]);/)?.[1];
  const duration = game.match(/const duration = ([\d_]+);/)?.[1];
  assert.ok(route && duration);
  assert.deepEqual(JSON.parse(route), courierRoute);
  assert.equal(Number(duration.replaceAll('_', '')), courierDuration);
});

test('the gardener replay uses the same puzzle engine as the playable HTML', () => {
  const game = source('../examples/dot-gardener.html');
  const server = source('../src/server/gardener-puzzle.mjs');
  const rules = (text, end) => {
    const start = text.indexOf('// ==RULES==');
    const finish = text.indexOf(end, start);
    assert.ok(start >= 0 && finish > start);
    return text.slice(start, finish).trimEnd();
  };
  assert.equal(rules(game, '// Breadth-first search'), rules(server, 'export { DIRS'));
});

test('firefly proof replays across frames and yields the actual score', () => {
  const round = createRound();
  const trace = [];
  for (const tick of [0, 310, 1200]) {
    while (round.tick < tick) stepRound(round);
    const target = round.fireflies.at(-1);
    assert.ok(target);
    const x = Math.round(target.x);
    const y = Math.round(target.y);
    assert.ok(captureFirefly(round, x, y));
    trace.push([round.tick, x, y]);
  }
  assert.equal(replayFirefly(trace, duration), round.score);
  assert.equal(replayFirefly([], duration), 0);
  assert.equal(replayFirefly(trace, duration - 1), null);
  assert.equal(replayFirefly([trace[1], trace[0]], duration), null);
  assert.equal(replayFirefly([[0, 0, 0]], duration), null);
  assert.equal(replayFirefly([[totalTicks, 100, 100]], duration), null);
});

test('one metronome swing awards score once and the timer is checked', () => {
  const round = metronomeRound();
  for (let tick = 0; tick < 30; tick++) stepMetronome(round);
  assert.equal(tapBeat(round), 'perfect');
  assert.equal(tapBeat(round), null);
  assert.equal(replayMetronome([round.tick], metronomeDuration), round.score);
  assert.equal(replayMetronome([30, 31], metronomeDuration), null);
  assert.equal(replayMetronome([30], metronomeDuration - 1), null);
});

test('spindle replay preserves drag direction and awards a full spool once', () => {
  const round = spindleRound();
  const proof = [];
  for (let tick = 1; tick <= 200 && !round.roll; tick++) {
    const theta = tick * Math.PI / 10;
    const pointer = [Math.round(spoolX + 50 * Math.cos(theta)), Math.round(spoolY + 50 * Math.sin(theta))];
    stepSpindle(round, pointer);
    proof.push([tick, ...pointer]);
  }
  assert.equal(round.roll, 1);
  assert.equal(Math.round(round.score), 350);
  proof.push([round.tick + 1]);
  assert.equal(replaySpindle(proof, spindleDuration), 350);
  assert.equal(replaySpindle([...proof, proof.at(-1)], spindleDuration), null);
  assert.equal(replaySpindle([[1, 401, 200]], spindleDuration), null);

  const reverse = proof.slice(0, 5).reverse().map((input, i) => [i + 1, input[1], input[2]]);
  assert.equal(replaySpindle(reverse, spindleDuration), 0);
});
