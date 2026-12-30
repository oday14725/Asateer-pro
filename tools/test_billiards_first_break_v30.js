'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const htmlPath = path.join(root, 'tools/reference/legacy_game_pool_assist_v44.html');
const html = fs.readFileSync(htmlPath, 'utf8');

// Verify the actual local-match setup uses the human seat and the shared constant.
assert.match(html, /const POOL_HUMAN_FIRST_BREAK_SEAT = 0;/,
  'seat 0 must be declared as the human opening-break seat');
assert.match(html,
  /stage: 'duel', _firstTurn: POOL_HUMAN_FIRST_BREAK_SEAT\};/,
  'direct local match setup must keep the human break seat');
assert.match(html,
  /tour\.stage = 'duel'; tour\._firstTurn = POOL_HUMAN_FIRST_BREAK_SEAT;/,
  'search/match-ready setup must keep the human break seat');
const playStart = html.indexOf('function playMatch() {');
const playEnd = html.indexOf('\nfunction canAct()', playStart);
assert.ok(playStart >= 0 && playEnd > playStart, 'playMatch() must be present');
const playMatch = html.slice(playStart, playEnd);
assert.match(playMatch,
  /const ft = POOL_HUMAN_FIRST_BREAK_SEAT;\s*state = Rules8\.create\(ft\);/,
  'playMatch must initialize the rules engine with the human seat');
assert.match(playMatch, /state\.turn === 0 \? 'انت بتكسر/,
  'opening toast must identify the user as the breaker');
assert.doesNotMatch(playMatch, /const ft\s*=\s*1\s*;/,
  'opponent must not be hardcoded as the opening breaker');

// Confirm the game's own control model: seat 0 is interactive, seat 1 is the bot.
assert.match(html,
  /return state\.winner == null && state\.turn === 0 && !botAnim/,
  'human actions must remain assigned to seat 0');
assert.match(html,
  /if \(state\.turn === 1 && !offline\[1\]\) botTimer = setTimeout\(botThink/,
  'the bot must still take seat 1 turns after the human breaks');

// Execute the real bundled physics/rules module, not a copied implementation.
const engineStart = html.indexOf("(function(root,factory){if(typeof module==='object'&&module.exports)");
const endMarker = 'return {Physics,Practice,Rules8,ENGINE_VERSION:"bl-real-20261206-1"};\n});';
const engineEnd = html.indexOf(endMarker, engineStart);
assert.ok(engineStart >= 0 && engineEnd > engineStart, 'embedded PoolEngine module must be found');
let engineSource = html.slice(engineStart, engineEnd + endMarker.length);
// The HTML asset is nested in a template literal; restore its escaped template delimiters.
engineSource = engineSource.replace(/\\`/g, '`').replace(/\\\$\{/g, '${');
const sandbox = {module: {exports: {}}, globalThis: null};
sandbox.globalThis = sandbox;
vm.runInNewContext(engineSource, sandbox, {timeout: 10000});
const {Rules8, ENGINE_VERSION} = sandbox.module.exports;
assert.equal(ENGINE_VERSION, 'bl-real-20261206-1');

const initial = Rules8.create(0);
assert.equal(initial.turn, 0, 'the user (seat 0) must receive the first break');
assert.equal(initial.isBreak, true, 'opening state must be marked as a break');
assert.equal(initial.ballInHand, true, 'cue ball must be placeable for the break');
assert.equal(initial.kitchen, true, 'opening cue placement must remain in the kitchen');

// If the human misses the rack, normal 8-ball logic passes the next turn to seat 1.
const miss = Rules8.evaluate(initial, {}, {
  balls: initial.balls.map(b => ({...b})),
  events: [],
  firstHit: null,
  railAfterHit: false
});
assert.equal(miss.foul, 'ما لمست ولا طابة');
assert.equal(miss.state.turn, 1, "after a foul on the user break, the opponent takes the turn");

// If the break legally pots an object ball, the user retains the turn as before.
const breakPotBalls = initial.balls.map(b => ({...b}));
if (breakPotBalls[1]) breakPotBalls[1].in = true;
const breakPot = Rules8.evaluate(initial, {}, {
  balls: breakPotBalls,
  events: [{t: 'pocket', id: 1}],
  firstHit: 1,
  railAfterHit: true
});
assert.equal(breakPot.foul, null);
assert.equal(breakPot.keep, true);
assert.equal(breakPot.state.turn, 0,
  'the user retains the table after legally potting an object ball on the break');

// Online-authoritative games stay server-owned; this patch only changes locally-created matches.
assert.match(html, /state=m\.state;sim=null;pendingAction=null;/,
  'server snapshots must continue to be accepted without client-side turn rewriting');

console.log('PASS: V30 user-first break setup');
console.log('PASS: opening state, foul handoff, legal break retention');
console.log('PASS: human seat 0 / bot seat 1 remains consistent');
console.log('PASS: online server-authoritative snapshots are not modified');
