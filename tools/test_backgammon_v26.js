#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const htmlPath = path.join(__dirname, '..', 'tools', 'reference', 'legacy_game_pool_assist_v44.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const match = html.match(/<script\b[^>]*id="asateer-backgammon-bot-v10"[^>]*>([\s\S]*?)<\/script>/i);
assert(match, 'V26 backgammon engine script is present');
const source = match[1];
const exportEnd = source.indexOf('  let enabled = false;');
assert(exportEnd > 0, 'engine diagnostics interface is available before bot runtime bridge');

const sandbox = {
  window: {},
  navigator: { hardwareConcurrency: 4 },
  console,
  Date,
  Map,
  Set,
  Math,
  Array,
  Number,
  Object,
  Error
};
vm.runInNewContext(source.slice(0, exportEnd) + "\n})();", sandbox, { timeout: 5000 });
const engine = sandbox.window.__asateerBackgammonEngine;
assert(engine, 'engine exported');

function mirrorPosition(pts) {
  return pts.slice().reverse().map(v => -v);
}
function makePosition(entries) {
  const pts = Array(24).fill(0);
  for (const [point, count] of entries) pts[point] = count;
  return pts;
}

// 21 unordered outcomes and their exact total probability.
assert.strictEqual(engine.diceOutcomes.length, 21, '21 distinct dice outcomes');
assert.strictEqual(engine.diceOutcomes.reduce((sum, roll) => sum + roll.weight, 0), 36, 'dice weights sum to 36');

// No-hit rule: a checker cannot land on a point occupied by the opponent.
{
  const pts = makePosition([[4, 1], [6, -1]]);
  const moves = engine.legalForDice(pts, 0, [2]);
  assert(!moves.some(m => m.from === 4 && m.to === 6), 'opponent-occupied point is not a legal landing');
}

// Critical single-point guard: a nearby enemy stack makes the guard valuable.
{
  const pts = makePosition([[10, 1], [12, -4]]);
  const guard = engine.guardControlPotential(pts, 0);
  assert(guard > 0, 'single checker guarding a nearby enemy stack has positive value');
  const mirrored = mirrorPosition(pts);
  const mirrorGuard = engine.guardControlPotential(mirrored, 1);
  assert(Math.abs(guard - mirrorGuard) < 1e-9, 'guard value is symmetric for both sides');
}

// Wall location matters: a chain with enemy checkers on its approach side
// must score above an equally long chain with the enemy on the wrong side.
{
  const effective = makePosition([[8, 1], [9, 1], [10, 1], [11, 1], [13, -4]]);
  const irrelevant = makePosition([[8, 1], [9, 1], [10, 1], [11, 1], [2, -4]]);
  assert(engine.barrierPressure(effective, 0) > engine.barrierPressure(irrelevant, 0), 'wall value is higher when it actually blocks the enemy approach');
}

// Breach forecast: enemy can take an empty landing point that our own checkers need.
{
  const exposed = makePosition([[8, 3], [9, 3], [12, -4]]);
  const breach = engine.breachForecast(exposed, 0);
  assert(breach > 0, 'reachable enemy landing into our movement corridor is detected');
  const remote = makePosition([[0, 3], [23, -4]]);
  assert.strictEqual(engine.breachForecast(remote, 0), 0, 'no breach value when neither side can contest a landing point');
  const mirrored = mirrorPosition(exposed);
  const mirrorBreach = engine.breachForecast(mirrored, 1);
  assert(Math.abs(breach - mirrorBreach) < 1e-9, 'breach forecast is symmetric for both sides');
}

// Regression case: when a remote legal move exists, the bot should not prefer
// moving the only guard and opening a landing square directly behind it.
{
  const pts = makePosition([
    [0, 1], [9, 1], [10, 1], [23, 12],
    [5, -11], [12, -4]
  ]);
  const result = engine.chooseMove(pts, 0, [1], 2, { maxNodes: 180000, maxMs: 1200 });
  assert(result.move, 'a legal move is selected in regression position');
  assert.notStrictEqual(result.move.from, 10, 'the critical guard is preserved when a safe alternative exists');
}

console.log('PASS: V26 backgammon engine tests');
console.log('PASS: 21 dice outcomes / exact probability weights');
console.log('PASS: no-hit landing legality');
console.log('PASS: wall placement is evaluated relative to enemy approach');
console.log('PASS: single-point guard value and side symmetry');
console.log('PASS: breach forecasting and side symmetry');
console.log('PASS: critical guard preserved in regression position');
