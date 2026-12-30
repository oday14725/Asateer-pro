#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const htmlPath = path.join(__dirname, '..', 'tools', 'reference', 'legacy_game_pool_assist_v44.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const match = html.match(/<script\b[^>]*id="asateer-backgammon-bot-v10"[^>]*>([\s\S]*?)<\/script>/i);
assert(match, 'V28 backgammon engine is present');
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

assert.strictEqual(engine.diceOutcomes.length, 21, '21 distinct dice outcomes');
assert.strictEqual(engine.diceOutcomes.reduce((sum, roll) => sum + roll.weight, 0), 36, 'dice weights sum to 36');

// A large start pile and one isolated runner should be valued below a more
// balanced deployment with multiple checkers in play.
{
  const runner = makePosition([[0, 14], [13, 1], [23, -15]]);
  const balanced = makePosition([[0, 13], [5, 1], [8, 1], [23, -15]]);
  const runnerFeatures = engine.deploymentFeatures(runner, 0, 0);
  const balancedFeatures = engine.deploymentFeatures(balanced, 0, 0);
  assert(runnerFeatures.isolation > balancedFeatures.isolation, 'isolated runner receives a dispersion penalty');
  assert(balancedFeatures.value > runnerFeatures.value, 'balanced deployment is preferred to a single distant runner');
  const mirrored = mirrorPosition(balanced);
  const mirroredFeatures = engine.deploymentFeatures(mirrored, 1, 0);
  assert(Math.abs(balancedFeatures.value - mirroredFeatures.value) < 1e-9, 'deployment score is symmetric across board orientation');
}

// In a representative midgame position, the engine should release another
// checker from the 13-checker start pile instead of repeatedly advancing the
// already-deployed runner. The same choice must hold for the mirrored player.
{
  const pts = makePosition([[0, 13], [5, 1], [8, 1], [23, -15]]);
  const result = engine.chooseMove(pts, 0, [2, 3], 3, { maxNodes: 350000, maxMs: 2500 });
  assert(result.move, 'side 0 receives a legal move');
  assert.strictEqual(result.move.from, 0, 'side 0 releases a new checker from the main stack');
  const mirrored = mirrorPosition(pts);
  const mirroredResult = engine.chooseMove(mirrored, 1, [2, 3], 3, { maxNodes: 350000, maxMs: 2500 });
  assert(mirroredResult.move, 'side 1 receives a legal move');
  assert.strictEqual(mirroredResult.move.from, 23, 'side 1 releases a new checker from the mirrored main stack');
}

// If the selected complete turn also includes a legal move from the start pile,
// that move should be played first without changing the final turn position.
{
  const pts = makePosition([[0, 13], [5, 1], [8, 1], [23, -15]]);
  const ends = engine.turnEnds(pts, 0, [1, 4]);
  const expected = ends.find(end => end.pts[0] === 12 && end.pts[1] === 1 && end.pts[5] === 1 && end.pts[12] === 1);
  assert(expected, 'two-die sequence that both deploys and advances is retained');
  assert.strictEqual(expected.seq[0].from, 0, 'deployment move is ordered first when the full turn remains legal');
}

// Existing V27's decisive six-point closure must outrank deployment bonuses.
{
  const pts = makePosition([
    [0, 9], [9, 1], [10, 1], [11, 1], [12, 1], [13, 1], [14, 1],
    [16, -4], [23, -11]
  ]);
  const result = engine.chooseMove(pts, 0, [6, 2], 3, { maxNodes: 240000, maxMs: 1800 });
  assert(result.move, 'prime closure position receives a legal move');
  assert.strictEqual(result.move.from, 9, 'decisive six-point prime closure still takes priority');
  assert.strictEqual(result.move.to, 15, 'the final escape gate is still sealed');
}

// Landing on an opponent-occupied point remains prohibited.
{
  const pts = makePosition([[4, 1], [6, -1]]);
  assert(!engine.legalForDice(pts, 0, [2]).some(move => move.from === 4 && move.to === 6), 'no-hit landing rule preserved');
}

console.log('PASS: V28 deployment balance and anti-runner scoring');
console.log('PASS: new-checker release selected by both board orientations');
console.log('PASS: legal move ordering releases the start stack first');
console.log('PASS: decisive six-point prime closure remains higher priority');
console.log('PASS: no-hit landing rule and 21 dice outcomes preserved');
