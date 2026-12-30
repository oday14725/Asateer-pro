#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const htmlPath = path.join(__dirname, '..', 'tools', 'reference', 'legacy_game_pool_assist_v44.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const match = html.match(/<script\b[^>]*id="asateer-backgammon-bot-v10"[^>]*>([\s\S]*?)<\/script>/i);
assert(match, 'V27 backgammon engine is present');
const source = match[1];
const exportEnd = source.indexOf('  let enabled = false;');
assert(exportEnd > 0, 'engine diagnostics interface exists');

const sandbox = {
  window: {}, navigator: { hardwareConcurrency: 4 }, console, Date,
  Map, Set, Math, Array, Number, Object, Error
};
vm.runInNewContext(source.slice(0, exportEnd) + '\n})();', sandbox, { timeout: 5000 });
const engine = sandbox.window.__asateerBackgammonEngine;
assert(engine, 'engine exported');

function mirrorPosition(pts) { return pts.slice().reverse().map(v => -v); }
function makePosition(entries) { const pts = Array(24).fill(0); for (const [point, count] of entries) pts[point] = count; return pts; }

assert.strictEqual(engine.diceOutcomes.length, 21, '21 distinct dice outcomes');
assert.strictEqual(engine.diceOutcomes.reduce((sum, roll) => sum + roll.weight, 0), 36, 'dice weights sum to 36');

{
  const pts = makePosition([[4, 1], [6, -1]]);
  assert(!engine.legalForDice(pts, 0, [2]).some(m => m.from === 4 && m.to === 6), 'no-hit landing rule preserved');
}

// The prime must be located in front of enemy stacks, not behind them.
{
  const sixPrime = makePosition([[10, 1], [11, 1], [12, 1], [13, 1], [14, 1], [16, -4], [23, -11]]);
  const fivePrime = makePosition([[10, 1], [11, 1], [12, 1], [13, 1], [14, 1], [16, -4], [23, -11]]);
  const wrongSide = makePosition([[10, 1], [11, 1], [12, 1], [13, 1], [14, 1], [4, -4], [0, -11]]);
  sixPrime[15] = 1;
  assert(engine.primeClosurePressure(sixPrime, 0) > engine.primeClosurePressure(fivePrime, 0), 'six-point prime outvalues five-point prime when both face the enemy');
  assert(engine.primeClosurePressure(fivePrime, 0) > engine.primeClosurePressure(wrongSide, 0), 'prime behind the enemy is not rewarded as an attack');
  const mirrored = mirrorPosition(sixPrime);
  assert(Math.abs(engine.primeClosurePressure(sixPrime, 0) - engine.primeClosurePressure(mirrored, 1)) < 1e-9, 'prime score is symmetric across board orientation');
}

// An existing six-point prime has one empty escape landing at its front edge.
// The bot should advance the wall one point and seal that gate before making
// an unrelated pip advance with the other checker.
{
  const pts = makePosition([
    [0, 9], [9, 1], [10, 1], [11, 1], [12, 1], [13, 1], [14, 1],
    [16, -4], [23, -11]
  ]);
  assert(engine.primeCompletionThreat(pts, 0) > 0, 'advancing the prime to seal the last escape landing is forecast');
  const ends = engine.turnEnds(pts, 0, [6, 2]);
  const sixPrimeEnd = ends.find(end => end.pts.slice(10, 16).every(v => v > 0));
  assert(sixPrimeEnd, 'legal complete turn can advance the six-point wall and seal the gate');
  const result = engine.chooseMove(pts, 0, [6, 2], 3, { maxNodes: 240000, maxMs: 1200 });
  assert(result.move, 'engine chooses a legal move');
  assert.strictEqual(result.move.from, 9, 'side 0 first move selects the checker that seals the sixth-point gate');
  assert.strictEqual(result.move.to, 15, "side 0 first move closes the opponent's final landing escape");

  const mirrored = mirrorPosition(pts);
  const mirrorResult = engine.chooseMove(mirrored, 1, [6, 2], 3, { maxNodes: 240000, maxMs: 1800 });
  assert(mirrorResult.move, 'mirrored side also receives a legal move');
  assert.strictEqual(mirrorResult.move.from, 14, 'side 1 first move preserves the same strategic choice after mirroring');
  assert.strictEqual(mirrorResult.move.to, 8, 'side 1 closes the mirrored final escape landing');
}

// Previous critical-guard and no-hit protections must remain available.
{
  const pts = makePosition([[10, 1], [12, -4]]);
  assert(engine.guardControlPotential(pts, 0) > 0, 'single-point guard still receives value');
  const mirrored = mirrorPosition(pts);
  assert(Math.abs(engine.guardControlPotential(pts, 0) - engine.guardControlPotential(mirrored, 1)) < 1e-9, 'guard score remains symmetric');
  const exposed = makePosition([[8, 3], [9, 3], [12, -4]]);
  assert(engine.breachForecast(exposed, 0) > 0, 'breach forecast remains active');
}

console.log('PASS: V27 legality and 21 dice outcomes');
console.log('PASS: offensive 4/5/6 prime scoring and directionality');
console.log('PASS: both sides advance a six-point prime to seal the final gate');
console.log('PASS: critical-guard and breach-aware protections retained');
