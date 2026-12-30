#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const htmlPath = path.join(__dirname, '..', 'tools', 'reference', 'legacy_game_pool_assist_v44.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const match = html.match(/<script\b[^>]*id="asateer-backgammon-bot-v10"[^>]*>([\s\S]*?)<\/script>/i);
assert(match, 'V29 directional attack-lane engine is present');
const source = match[1];
const exportEnd = source.indexOf('  let enabled = false;');
assert(exportEnd > 0, 'engine diagnostics interface exists');

const sandbox = {
  window: {}, navigator: { hardwareConcurrency: 4 }, console, Date,
  Map, Set, Math, Array, Number, Object, Error
};
vm.runInNewContext(source.slice(0, exportEnd) + '\n})();', sandbox, { timeout: 8000 });
const engine = sandbox.window.__asateerBackgammonEngine;
assert(engine, 'engine exported');

function makePosition(entries) {
  const pts = Array(24).fill(0);
  for (const [point, count] of entries) pts[point] = count;
  return pts;
}
function mirrorPosition(pts) { return pts.slice().reverse().map(value => -value); }

assert.deepStrictEqual(Array.from(engine.attackLaneBounds(0)), [12, 17], 'white attack lane matches the upper-right visual quadrant');
assert.deepStrictEqual(Array.from(engine.attackLaneBounds(1)), [6, 11], 'black attack lane is the mirrored lower-right quadrant');
assert.strictEqual(engine.diceOutcomes.length, 21, '21 distinct dice outcomes');
assert.strictEqual(engine.diceOutcomes.reduce((sum, roll) => sum + roll.weight, 0), 36, 'dice weights sum to 36');

// The same enemy-facing six-prime must be preferred in the designated attack
// corridor (12-17), not in white's own bottom-left starting area (0-5).
{
  const localStartWall = makePosition([
    [0, 10], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1],
    [19, -4], [23, -11]
  ]);
  const enemyFacingWall = makePosition([
    [0, 10], [12, 1], [13, 1], [14, 1], [15, 1], [16, 1],
    [19, -4], [23, -11]
  ]);
  assert(engine.primeLaneMultiplier(12, 17, 0) > engine.primeLaneMultiplier(0, 5, 0), 'attack-lane prime has a larger directional multiplier');
  assert(engine.attackLaneDevelopment(enemyFacingWall, 0) > engine.attackLaneDevelopment(localStartWall, 0), 'forward attack lane is valued above local start-side clustering');
  assert(engine.primeClosurePressure(enemyFacingWall, 0) > engine.primeClosurePressure(localStartWall, 0), 'enemy-facing prime outvalues a similar prime in the own start zone');
  assert(engine.evaluate(enemyFacingWall) > engine.evaluate(localStartWall), 'whole-position evaluation prefers the enemy-facing blockade');
}

// Exact mirror check: side 1 should receive the same lane and prime values.
{
  const position = makePosition([
    [0, 10], [12, 1], [13, 1], [14, 1], [15, 1], [16, 1],
    [19, -4], [23, -11]
  ]);
  const mirrored = mirrorPosition(position);
  assert(Math.abs(engine.attackLaneDevelopment(position, 0) - engine.attackLaneDevelopment(mirrored, 1)) < 1e-9, 'attack-lane score is symmetric');
  assert(Math.abs(engine.primeClosurePressure(position, 0) - engine.primeClosurePressure(mirrored, 1)) < 1e-9, 'prime pressure is symmetric');
  assert(Math.abs(engine.primeLaneMultiplier(12, 17, 0) - engine.primeLaneMultiplier(6, 11, 1)) < 1e-9, 'lane multiplier is symmetric');
}

// When a checker can enter the designated corridor, the move search should
// favor that route for both orientations rather than creating a local start-area wall.
{
  const position = makePosition([[10, 8], [11, 7], [19, -4], [23, -11]]);
  const result = engine.chooseMove(position, 0, [1, 2], 3, { maxNodes: 300000, maxMs: 1500 });
  assert(result.move, 'side 0 chooses a legal corridor move');
  assert.strictEqual(result.move.from, 11, 'side 0 moves the checker already nearest the attack corridor');
  assert.strictEqual(result.move.to, 13, 'side 0 enters the upper-right attack corridor');

  const mirrored = mirrorPosition(position);
  const mirrorResult = engine.chooseMove(mirrored, 1, [1, 2], 3, { maxNodes: 300000, maxMs: 1500 });
  assert(mirrorResult.move, 'side 1 chooses a legal mirrored corridor move');
  assert.strictEqual(mirrorResult.move.from, 12, 'side 1 moves the mirrored checker');
  assert.strictEqual(mirrorResult.move.to, 10, 'side 1 enters the lower-right attack corridor');
}

// Old critical behaviors remain unchanged.
{
  const pts = makePosition([[4, 1], [6, -1]]);
  assert(!engine.legalForDice(pts, 0, [2]).some(move => move.from === 4 && move.to === 6), 'opponent-occupied landing remains illegal');
  const guard = makePosition([[10, 1], [12, -4]]);
  assert(engine.guardControlPotential(guard, 0) > 0, 'single-point guard still receives value');
  assert(engine.breachForecast(makePosition([[8, 3], [9, 3], [12, -4]]), 0) > 0, 'breach forecast remains active');
}

console.log('PASS: V29 visual attack-lane mapping (white 12-17 / black 6-11)');
console.log('PASS: offensive prime is directed toward the opponent route, not the own start area');
console.log('PASS: attack-lane, prime and multiplier remain symmetric for both players');
console.log('PASS: chooseMove advances into the correct attack corridor for both sides');
console.log('PASS: no-hit legality, critical-guard and breach forecasts retained');
console.log('PASS: 21 exact weighted dice outcomes preserved');
