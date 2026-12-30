// Extracted from Asateer Pro V38 game_pool_assist_pro.html.
// Original engine source retained; HTML string escapes normalized for standalone JS.
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.PoolEngine=factory();})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const Physics = (() => {
  const W = 1000, H = 500, R = 17;      // 3.4% of the table length: the ball as it is DRAWN in the reference video (19 px on a 560 px cloth). Was 16.
  const DT = 1 / 480;                 // fixed step → deterministic
  const ROLL_DECEL = 36, LINEAR_DAMP = 0.22, STOP = 3;   // measured frame by frame on the owner's reference video: a slow ball loses ~0.035 table lengths/s every second (36 units/s2), a fast one clearly more (speed-proportional part)
  const BALL_REST = 0.95, CUSHION_REST = 0.80, MAX_SPEED = 2150;   // reference video: a full-power shot travels ~2.0-2.1 table lengths per second (was 3160 = 3.2 lengths/s)
  const C = 52, S = 33, J = 28;       // corner mouth, side half-mouth, jaw depth - in proportion to the larger ball (mouth = 1.5 balls)

  const POCKETS = [
    {x:-8,y:-8,r:30},{x:W/2,y:-19,r:26},{x:W+8,y:-8,r:30},
    {x:-8,y:H+8,r:30},{x:W/2,y:H+19,r:26},{x:W+8,y:H+8,r:30}
  ];
  const RAILS = [ // polylines (inner cushion edges incl. jaws)
    [[C-J,-J],[C,0],[W/2-S,0],[W/2-S+7,-J]],
    [[W/2+S-7,-J],[W/2+S,0],[W-C,0],[W-C+J,-J]],
    [[C-J,H+J],[C,H],[W/2-S,H],[W/2-S+7,H+J]],
    [[W/2+S-7,H+J],[W/2+S,H],[W-C,H],[W-C+J,H+J]],
    [[-J,C-J],[0,C],[0,H-C],[-J,H-C+J]],
    [[W+J,C-J],[W,C],[W,H-C],[W+J,H-C+J]]
  ];
  const SEGS = [];
  for (const p of RAILS) for (let i = 0; i < p.length - 1; i++) {
    const [x1,y1] = p[i], [x2,y2] = p[i+1];
    SEGS.push({x1,y1,x2,y2,ex:x2-x1,ey:y2-y1,len2:(x2-x1)**2+(y2-y1)**2});
  }

  const type = id => id === 0 ? 'cue' : id === 8 ? 'eight' : id < 8 ? 'solid' : 'stripe';

  function createRack(rng = Math.random) {
    const others = [1,2,3,4,5,6,7,9,10,11,12,13,14,15];
    for (let i = others.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [others[i], others[j]] = [others[j], others[i]]; }
    // back corners: one solid + one stripe
    const solid = others.find(n => n < 8), stripe = others.find(n => n > 8);
    const rest = others.filter(n => n !== solid && n !== stripe);
    const order = new Array(15);
    order[4] = 8; order[10] = solid; order[14] = stripe;
    let k = 0; for (let i = 0; i < 15; i++) if (order[i] === undefined) order[i] = rest[k++];
    const d = 2 * R + 0.05, dx = d * 0.8660254037844386, fx = W * 0.73, balls = [{id:0,x:W*0.25,y:H/2,vx:0,vy:0,in:false}];
    let s = 0;
    for (let row = 0; row < 5; row++) for (let j = 0; j <= row; j++)
      balls.push({id:order[s++], x:fx + row*dx, y:H/2 + (j - row/2)*d, vx:0, vy:0, in:false});
    return balls.sort((a,b) => a.id - b.id);
  }

  class Simulation {
    constructor(balls) {
      this.balls = balls.map(b => ({...b}));
      this.events = [];        // rule-relevant: firstHit, cushion, pocket
      this.sfx = [];           // client-only sound cues
      this.firstHit = null; this.railAfterHit = false; this.steps = 0;
      this.spin = {x:0, y:0}; this.atRest = true;
    }
    strike(shot) {
      const cue = this.balls[0];
      let {dirX, dirY, power, spinX = 0, spinY = 0} = shot;
      const l = Math.sqrt(dirX*dirX + dirY*dirY) || 1;
      power = Math.min(1, Math.max(0.02, power));
      // Gentle taps stay precise; medium/firm strokes keep their pace after impact.
      const sp = MAX_SPEED * power * (0.78 + 0.22 * Math.min(1, power / 0.25));
      cue.vx = dirX / l * sp; cue.vy = dirY / l * sp;
      this.spin = {x: Math.max(-1, Math.min(1, spinX)), y: Math.max(-1, Math.min(1, spinY))};
      this.atRest = false;
    }
    step() {
      const bs = this.balls;
      for (const b of bs) {
        if (b.in) continue;
        const s2 = b.vx*b.vx + b.vy*b.vy;
        if (s2 === 0) continue;
        const s = Math.sqrt(s2);
        let ns = s - (ROLL_DECEL + s * LINEAR_DAMP) * DT;
        if (ns < STOP) ns = 0;
        const f = ns / s; b.vx *= f; b.vy *= f;
        b.x += b.vx * DT; b.y += b.vy * DT;
      }
      this.spin.y *= 0.9988; this.spin.x *= 0.9994;
      // ball-ball
      for (let i = 0; i < bs.length; i++) { const a = bs[i]; if (a.in) continue;
        for (let j = i + 1; j < bs.length; j++) { const b = bs[j]; if (b.in) continue;
          const dx = b.x - a.x, dy = b.y - a.y, d2 = dx*dx + dy*dy, m = 2*R;
          if (d2 >= m*m || d2 === 0) continue;
          const d = Math.sqrt(d2), nx = dx/d, ny = dy/d, ov = (m - d) / 2;
          a.x -= nx*ov; a.y -= ny*ov; b.x += nx*ov; b.y += ny*ov;
          const rv = (a.vx - b.vx)*nx + (a.vy - b.vy)*ny;
          if (rv <= 0) continue;
          const cue = a.id === 0 ? a : b.id === 0 ? b : null;
          let pvx = 0, pvy = 0, pv = 0;
          if (cue) { pv = Math.sqrt(cue.vx*cue.vx + cue.vy*cue.vy); pvx = pv ? cue.vx/pv : 0; pvy = pv ? cue.vy/pv : 0; }
          const imp = rv * (1 + BALL_REST) / 2;
          a.vx -= imp*nx; a.vy -= imp*ny; b.vx += imp*nx; b.vy += imp*ny;
          if (cue) {
            if (this.firstHit === null) { this.firstHit = cue === a ? b.id : a.id; this.events.push({t:'firstHit', id:this.firstHit}); }
            if (this.spin.y !== 0) { // follow (+) / draw (-)
              const k = this.spin.y * rv * 0.62;
              cue.vx += pvx * k; cue.vy += pvy * k; this.spin.y *= 0.25;
            }
          }
          this.sfx.push({t:'ball', v:rv});
        }
      }
      // cushions + pockets
      for (const b of bs) {
        if (b.in) continue;
        for (const s of SEGS) {
          let t = ((b.x - s.x1)*s.ex + (b.y - s.y1)*s.ey) / s.len2; t = t < 0 ? 0 : t > 1 ? 1 : t;
          const px = s.x1 + s.ex*t, py = s.y1 + s.ey*t, dx = b.x - px, dy = b.y - py, d2 = dx*dx + dy*dy;
          if (d2 >= R*R || d2 === 0) continue;
          const d = Math.sqrt(d2), nx = dx/d, ny = dy/d;
          b.x = px + nx*R; b.y = py + ny*R;
          const vn = b.vx*nx + b.vy*ny;
          if (vn >= 0) continue;
          const tx = -ny, ty = nx; let vt = b.vx*tx + b.vy*ty;
          if (b.id === 0 && this.spin.x !== 0) { // english: kick to the right of travel
            const sp = Math.sqrt(b.vx*b.vx + b.vy*b.vy), rx = -b.vy/sp, ry = b.vx/sp;
            vt += this.spin.x * (-vn) * 0.4 * (rx*tx + ry*ty); this.spin.x *= 0.5;
          }
          b.vx = -vn*CUSHION_REST*nx + vt*0.985*tx; b.vy = -vn*CUSHION_REST*ny + vt*0.985*ty;
          if (this.firstHit !== null) this.railAfterHit = true;
          this.events.push({t:'cushion', id:b.id}); this.sfx.push({t:'cushion', v:-vn});
        }
        for (let p = 0; p < 6; p++) { const P = POCKETS[p], dx = b.x - P.x, dy = b.y - P.y;
          if (dx*dx + dy*dy < P.r*P.r || b.x < -45 || b.x > W+45 || b.y < -45 || b.y > H+45) {
            this.sfx.push({t:'pocket', v:1, id:b.id, p, x:b.x, y:b.y, vx:b.vx, vy:b.vy});   // visual: sink animation
            b.in = true; b.vx = b.vy = 0; b.pocket = p;
            this.events.push({t:'pocket', id:b.id, p}); break;
          }
        }
      }
      this.steps++;
      let moving = false; for (const b of bs) if (!b.in && (b.vx || b.vy)) { moving = true; break; }
      this.atRest = !moving || this.steps > 480 * 40;
    }
    runToRest() { while (!this.atRest) this.step(); return this; }
  }

  function placeValid(balls, x, y, kitchen) {
    if (x < R || x > W - R || y < R || y > H - R) return false;
    if (kitchen && x > W * 0.25) return false;
    for (const b of balls) if (b.id !== 0 && !b.in && (b.x-x)**2 + (b.y-y)**2 < (2*R+0.5)**2) return false;
    return true;
  }

  return {W, H, R, DT, POCKETS, RAILS, C, S, J, MAX_SPEED, type, createRack, Simulation, placeValid};
})();

/* =====================================================================
   PRACTICE RULES (solo). Later replaced by full 8-ball rules on server.
   resolveShot(state, action) → new state. Same pattern online.
   ===================================================================== */
const Practice = (() => {
  const {W, H} = Physics;
  function create() { return {balls: Physics.createRack(), shots:0, fouls:0, ballInHand:true, kitchen:true, done:false}; }
  function prepare(state, action) {
    const balls = state.balls.map(b => ({...b}));
    if (state.ballInHand && action.cuePos) Object.assign(balls[0], {x:action.cuePos.x, y:action.cuePos.y, in:false, vx:0, vy:0});
    return balls;
  }
  function evaluate(state, action, sim) {
    const balls = sim.balls.map(b => ({...b, vx:0, vy:0}));
    const potted = sim.events.filter(e => e.t === 'pocket').map(e => e.id);
    let msg = '', foul = false;
    const next = {...state, balls, shots: state.shots + 1, ballInHand:false, kitchen:false};
    if (potted.includes(0)) { foul = true; msg = 'الكرة البيضاء دخلت — كرة باليد'; }
    else if (sim.firstHit === null) { foul = true; msg = 'ما لمست ولا كرة — كرة باليد'; }
    if (potted.includes(8)) {
      const left = balls.filter(b => b.id !== 0 && b.id !== 8 && !b.in).length;
      if (left > 0 || foul) { // respot the 8
        const e = balls[8]; e.in = false; e.x = W * 0.73; e.y = H / 2;
        while (balls.some(b => b.id !== 8 && !b.in && (b.x-e.x)**2 + (b.y-e.y)**2 < (2*Physics.R+1)**2)) e.x += 2;
        msg = msg || 'الـ 8 لازم تكون آخر وحدة — رجعناها';
      } else { next.done = true; msg = 'خلّصت الطاولة!'; }
    }
    if (foul) {
      next.fouls++; next.ballInHand = true;
      const c = balls[0];
      if (c.in) { c.in = false; c.x = W * 0.25; c.y = H / 2;
        while (!Physics.placeValid(balls, c.x, c.y, false)) c.y += 3; }
    }
    if (!msg && potted.length) msg = potted.length > 1 ? `دخلت ${potted.length} كرات!` : 'حلوة! 👌';
    return {state: next, msg, potted};
  }
  return {create, prepare, evaluate};
})();


/* =====================================================================
   8-BALL RULES (shared-ready). Pure functions on plain JSON state.
   Online: the server calls resolve(state, action) and broadcasts the result.
   ===================================================================== */
const Rules8 = (() => {
  const {W, H, R} = Physics;
  const groupOf = id => id === 0 ? 'cue' : id === 8 ? 'eight' : id < 8 ? 'solid' : 'stripe';
  function create(firstTurn = 0) {
    return {balls: Physics.createRack(), turn: firstTurn, groups: [null, null], ballInHand: true, kitchen: true,
            isBreak: true, winner: null, shots: 0, lastFoul: null};
  }
  const remaining = (balls, g) => balls.filter(b => !b.in && groupOf(b.id) === g).map(b => b.id);
  function targets(state, p) {
    const g = state.groups[p];
    if (!g) return state.balls.filter(b => !b.in && b.id !== 0 && b.id !== 8).map(b => b.id);
    const r = remaining(state.balls, g);
    return r.length ? r : [8];
  }
  const prepare = Practice.prepare;
  function respot8(balls) {
    const e = balls[8]; e.in = false; e.x = W * 0.73; e.y = H / 2;
    while (balls.some(b => b.id !== 8 && !b.in && (b.x - e.x) ** 2 + (b.y - e.y) ** 2 < (2 * R + 1) ** 2)) e.x += 2;
  }
  function evaluate(state, action, sim) {
    const me = state.turn, opp = 1 - me;
    const balls = sim.balls.map(b => ({...b, vx: 0, vy: 0}));
    const potted = sim.events.filter(e => e.t === 'pocket').map(e => e.id);
    const objPotted = potted.filter(id => id !== 0);
    const legal = targets(state, me);
    const onEight = !!state.groups[me] && legal.length === 1 && legal[0] === 8;
    const first = sim.firstHit;
    let foul = null;
    if (potted.includes(0)) foul = 'البيضاء دخلت الجيبة';
    else if (first === null) foul = 'ما لمست ولا طابة';
    else if (!state.isBreak && !legal.includes(first)) foul = state.groups[me] ? 'لمست طابة الخصم أول' : 'ما بيصير تلمس الـ 8 أول';
    else if (!state.isBreak && objPotted.length === 0 && !sim.railAfterHit) foul = 'ولا طابة لمست الحافة';
    const next = {...state, balls, shots: state.shots + 1, ballInHand: false, kitchen: false, isBreak: false,
                  groups: [...state.groups], lastFoul: foul};
    let msg = '';
    if (potted.includes(8)) {
      if (state.isBreak) { respot8(balls); msg = 'الـ 8 دخلت عالكسرة — رجعناها'; }
      else if (onEight && !foul) {
        const ev = sim.events.find(e => e.t === 'pocket' && e.id === 8);
        if (action.calledPocket === ev.p) { next.winner = me; return {state: next, msg: 'دخّل الـ 8 بالجيبة اللي حددها 🎱', foul: null, potted, keep: false}; }
        next.winner = opp; return {state: next, msg: 'الـ 8 دخلت بغير الجيبة اللي انحددت', foul: 'wrong-pocket', potted, keep: false};
      }
      else { next.winner = opp; return {state: next, msg: foul ? 'الـ 8 دخلت مع خطأ' : 'الـ 8 دخلت قبل وقتها', foul: foul || 'eight', potted, keep: false}; }
    }
    if (!foul && !state.isBreak && !state.groups[me]) {
      const firstObj = objPotted.find(id => id !== 8);
      if (firstObj !== undefined) {
        const g = groupOf(firstObj); next.groups[me] = g; next.groups[opp] = g === 'solid' ? 'stripe' : 'solid';
        msg = g === 'solid' ? 'صارت طاباته: السادة 1-7' : 'صارت طاباته: المخططة 9-15';
      }
    }
    let keep = false;
    if (!foul) {
      if (state.isBreak) keep = objPotted.some(id => id !== 8);
      else { const g = next.groups[me]; keep = !!g && objPotted.some(id => groupOf(id) === g); }
    }
    if (foul) {
      next.turn = opp; next.ballInHand = true;
      const c = balls[0];
      if (c.in) { c.in = false; c.x = W * 0.25; c.y = H / 2; while (!Physics.placeValid(balls, c.x, c.y, false)) c.y += 3; }
      msg = 'خطأ: ' + foul;
    } else if (!keep) next.turn = opp;
    return {state: next, msg, foul, potted, keep};
  }
  function resolve(state, action) {
    const sim = new Physics.Simulation(prepare(state, action));
    sim.strike(action.shot); sim.runToRest();
    return evaluate(state, action, sim);
  }
  // the shooter must call a pocket for the 8 (action.calledPocket = 0..5) when this is true
  const mustCall = (state, p) => !state.isBreak && !!state.groups[p] && targets(state, p)[0] === 8;
  function timeout(state) {
    return {...state, balls: state.balls.map(b => ({...b})), turn: 1 - state.turn, ballInHand: true, kitchen: state.isBreak, lastFoul: 'timeout'};
  }
  return {create, targets, groupOf, remaining, prepare, evaluate, resolve, timeout, mustCall};
})();
return {Physics,Practice,Rules8,ENGINE_VERSION:"bl-real-20261206-1"};
});
