/*
 * Asateer Pool Assist - deterministic preview adapter.
 * Extracted from the V38 __poolAssistPredict implementation.
 * Depends only on the local PoolEngine module; no DOM, network, or site bridge.
 * Engine parameters and sampling thresholds intentionally remain unchanged.
 */
(function(root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./pool_engine.js'));
  else root.PoolAssistPreview = factory(root.PoolEngine);
})(typeof globalThis !== 'undefined' ? globalThis : this, function(PoolEngine) {
  'use strict';
  if (!PoolEngine || !PoolEngine.Physics) throw new Error('PoolEngine is required');

  function predict(input) {
    const {balls, cue, dir, power, spin} = input || {};
    if (!Array.isArray(balls) || !cue || !dir || !spin) throw new TypeError('balls, cue, dir and spin are required');
    const usedPower = Math.max(0.1, Math.min(1, Number(power)));
    const starting = balls.map(b => ({...b}));
    const white = starting.find(b => b.id === 0);
    if (!white) throw new Error('Cue ball (id 0) is missing');
    white.x = Number(cue.x); white.y = Number(cue.y);
    white.vx = 0; white.vy = 0; white.in = false;

    const prediction = new PoolEngine.Physics.Simulation(starting);
    prediction.strike({dirX:Number(dir.x), dirY:Number(dir.y), power:usedPower,
      spinX:Number(spin.x || 0), spinY:Number(spin.y || 0)});
    const paths = new Map(starting.map(b => [b.id, [{x:b.x, y:b.y}]]));
    const last = new Map(starting.map(b => [b.id, {x:b.x, y:b.y}]));
    const pockets = [];
    let firstHit = null, eventIndex = 0;
    const maxSteps = 480 * 40 + 2;
    for (let step = 0; step < maxSteps && !prediction.atRest; step++) {
      prediction.step();
      while (eventIndex < prediction.events.length) {
        const ev = prediction.events[eventIndex++];
        const ball = prediction.balls.find(b => b.id === ev.id);
        if (ev.t === 'firstHit' && ball && !firstHit) firstHit = {id:ev.id, x:ball.x, y:ball.y};
        if (ev.t === 'pocket') {
          pockets.push({id:ev.id, pocket:ev.p, x:ball ? ball.x : null, y:ball ? ball.y : null});
          if (ball) {
            const line = paths.get(ball.id), prev = last.get(ball.id);
            if (line && (!prev || Math.hypot(prev.x-ball.x, prev.y-ball.y) > 0.05)) {
              line.push({x:ball.x, y:ball.y});
              last.set(ball.id, {x:ball.x, y:ball.y});
            }
          }
        }
      }
      if (step % 10 === 0 || prediction.atRest) {
        for (const b of prediction.balls) {
          if (b.in) continue;
          const p = last.get(b.id);
          const d2 = p ? (b.x-p.x)*(b.x-p.x) + (b.y-p.y)*(b.y-p.y) : Infinity;
          const threshold = prediction.atRest ? 0.25 : 5.5;
          if (!p || d2 > threshold) {
            paths.get(b.id).push({x:b.x, y:b.y});
            last.set(b.id, {x:b.x, y:b.y});
          }
        }
      }
    }
    const finalBalls = prediction.balls.filter(b => !b.in).map(b => ({id:b.id, x:b.x, y:b.y}));
    return {paths:Array.from(paths, ([id, points]) => ({id, points})), finalBalls,
      pockets, firstHit, railAfterHit:!!prediction.railAfterHit, power:usedPower,
      steps:prediction.steps, engineVersion:PoolEngine.ENGINE_VERSION};
  }
  return {predict, ENGINE_VERSION:PoolEngine.ENGINE_VERSION};
});
