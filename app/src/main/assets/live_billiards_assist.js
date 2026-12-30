(function asateerLivePoolAssistInstall(){
  'use strict';
  if (window.__asateerLivePoolAssistInstalled) return;
  if (typeof drawGuide !== 'function' || typeof canAct !== 'function' ||
      typeof Physics === 'undefined' || typeof Rules8 === 'undefined') {
    console.warn('[Asateer Pool Assist] live billiards API is not ready');
    return;
  }
  window.__asateerLivePoolAssistInstalled = true;

const __poolAssist = {enabled: true, previewPower: 1, cacheKey: '', cacheAt: 0, cache: null};
function __poolAssistResetForNewGame() {
  // Every new practice session or match starts with full prediction power.
  // The player can still lower or raise it at any time using the range control.
  __poolAssist.previewPower = 1;
  __poolAssist.cacheKey = '';
  __poolAssist.cacheAt = 0;
  __poolAssist.cache = null;
  const slider = document.getElementById('paPower');
  const value = document.getElementById('paValue');
  if (slider) slider.value = '100';
  if (value) value.textContent = '100% · محاكاة الفيزياء';
}
function __poolAssistUiInit() {
  const btn = document.getElementById('paToggle'), slider = document.getElementById('paPower'), value = document.getElementById('paValue'), ui = document.getElementById('poolAssistUi');
  const panel = document.getElementById('paPanel'), collapse = document.getElementById('paCollapse'), drag = document.getElementById('paDrag'), stage = document.getElementById('stage');
  if (!btn || !slider || !value || !ui || !panel || !collapse || !drag || !stage) return;
  const refresh = () => {
    btn.setAttribute('aria-pressed', __poolAssist.enabled ? 'true' : 'false');
    btn.textContent = __poolAssist.enabled ? '🎯 المسارات الاحترافية: ON' : '🎯 المسارات الاحترافية: OFF';
    value.textContent = Math.round(__poolAssist.previewPower * 100) + '% · محاكاة الفيزياء';
    __poolAssist.cacheKey = '';
  };
  btn.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); __poolAssist.enabled = !__poolAssist.enabled; refresh(); });
  slider.addEventListener('input', e => { e.stopPropagation(); __poolAssist.previewPower = Math.max(0.1, Math.min(1, Number(slider.value) / 100)); refresh(); });
  collapse.addEventListener('click', e => {
    e.preventDefault(); e.stopPropagation();
    const collapsed = ui.classList.toggle('pa-collapsed');
    collapse.textContent = collapsed ? '+' : '−';
    collapse.title = collapsed ? 'إظهار قائمة المود' : 'إخفاء قائمة المود بالكامل';
    collapse.setAttribute('aria-label', collapse.title);
    collapse.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
  });
  // Drag only from the dotted handle so normal taps on ON/OFF and the slider remain usable.
  let moving = null;
  drag.addEventListener('pointerdown', e => {
    e.preventDefault(); e.stopPropagation();
    const sr = stage.getBoundingClientRect(), ur = ui.getBoundingClientRect();
    moving = {id:e.pointerId, x:e.clientX, y:e.clientY, left:ur.left-sr.left, top:ur.top-sr.top, sr};
    try { drag.setPointerCapture(e.pointerId); } catch (_) {}
  });
  drag.addEventListener('pointermove', e => {
    if (!moving || moving.id !== e.pointerId) return;
    e.preventDefault(); e.stopPropagation();
    const maxLeft = Math.max(0, moving.sr.width-ui.offsetWidth), maxTop = Math.max(0, moving.sr.height-ui.offsetHeight);
    const left = Math.max(0, Math.min(maxLeft, moving.left + e.clientX-moving.x));
    const top = Math.max(0, Math.min(maxTop, moving.top + e.clientY-moving.y));
    ui.style.left = left+'px'; ui.style.top = top+'px'; ui.style.right = 'auto'; ui.style.bottom = 'auto';
  });
  const endMove = e => { if (moving && moving.id === e.pointerId) moving = null; };
  drag.addEventListener('pointerup', endMove); drag.addEventListener('pointercancel', endMove);
  ui.addEventListener('pointerdown', e => e.stopPropagation());
  ui.addEventListener('touchstart', e => e.stopPropagation(), {passive: true});
  refresh();
}
function __poolAssistKey(cue, dir, usedPower) {
  const ballsKey = state.balls.map(b => [b.id, b.x.toFixed(1), b.y.toFixed(1), b.in ? 1 : 0, (b.vx || 0).toFixed(1), (b.vy || 0).toFixed(1)].join(':')).join('|');
  return [cue.x.toFixed(1), cue.y.toFixed(1), dir.x.toFixed(3), dir.y.toFixed(3), usedPower.toFixed(3), spin.x.toFixed(2), spin.y.toFixed(2), state.shots || 0, ballsKey].join(';');
}
function __poolAssistPredict(cue, dir) {
  if (!state || !Array.isArray(state.balls) || !canAct()) return null;
  const usedPower = power >= 0.03 ? power : __poolAssist.previewPower;
  const key = __poolAssistKey(cue, dir, usedPower), now = performance.now();
  if (__poolAssist.cache && key === __poolAssist.cacheKey) return __poolAssist.cache;
  if (__poolAssist.cache && now - __poolAssist.cacheAt < 135) return __poolAssist.cache;
  __poolAssist.cacheKey = key; __poolAssist.cacheAt = now;
  try {
    if (!window.AndroidPoolEngine || !AndroidPoolEngine.isAvailable()) throw new Error('libpoolengine.so unavailable');
    const starting = state.balls.map(b => ({...b}));
    const white = starting.find(b => b.id === 0);
    if (!white) return null;
    white.x = cue.x; white.y = cue.y; white.vx = 0; white.vy = 0; white.in = false;
    const request = {balls: starting, shot: {dx:dir.x, dy:dir.y, power:usedPower, spinX:spin.x, spinY:spin.y}};
    const nativeResult = JSON.parse(AndroidPoolEngine.predict(JSON.stringify(request)));
    if (!nativeResult || nativeResult.error) throw new Error(nativeResult && nativeResult.error || 'Native prediction failed');
    __poolAssist.cache = {paths:nativeResult.paths, finalBalls:nativeResult.finalBalls, pockets:nativeResult.pockets,
      firstHit:nativeResult.firstHit, railAfterHit:!!nativeResult.railAfterHit, power:usedPower,
      steps:nativeResult.steps, engineVersion:nativeResult.engineVersion};
    return __poolAssist.cache;
  } catch (e) {
    console.error('[PoolAssist Native]', e);
    __poolAssist.cache = null;
    return null;
  }
}
function __poolAssistSetEightWarning(message) {
  const el = document.getElementById('paEightWarning');
  if (!el) return;
  const next = message || '';
  if (el.textContent !== next) el.textContent = next;
  el.hidden = !next;
}
function __poolAssistEightLossWarning(pred) {
  if (mode !== 'match' || !state || state.winner != null || state.isBreak) return '';
  const eight = (pred?.pockets || []).find(p => Number(p.id) === 8);
  if (!eight) return '';
  const onEight = Rules8.mustCall(state, state.turn);
  if (!onEight) return '⚠️ تحذير: الكرة السوداء ستدخل قبل وقتها — ستخسر المباراة!';
  const scratch = (pred.pockets || []).some(p => Number(p.id) === 0);
  const firstId = Number.isInteger(pred.firstHit?.id) ? pred.firstHit.id : null;
  const legalTargets = Rules8.targets(state, state.turn);
  const objectPotted = (pred.pockets || []).some(p => Number(p.id) !== 0);
  const foul = scratch || firstId === null || !legalTargets.includes(firstId) || (!objectPotted && !pred.railAfterHit);
  if (foul) return '⚠️ تحذير: الكرة السوداء ستدخل مع خطأ — ستخسر المباراة!';
  if (typeof calledPocket === 'undefined' || calledPocket !== eight.pocket)
    return '⚠️ تحذير: الكرة السوداء ستدخل في جيب غير المحدد — ستخسر المباراة!';
  return '';
}
function __poolAssistDraw(pred) {
  if (!pred) { __poolAssistSetEightWarning(''); return; }
  __poolAssistSetEightWarning(__poolAssistEightLossWarning(pred));
  ctx.save();
  // Full simulated trajectories for the cue ball and every object ball that moves.
  for (const path of pred.paths) {
    if (!path.points || path.points.length < 2) continue;
    ctx.save();
    ctx.globalAlpha = path.id === 0 ? 0.94 : 0.78;
    ctx.strokeStyle = path.id === 0 ? '#64dcff' : colorOf(path.id);
    ctx.lineWidth = path.id === 0 ? 3.2 : 2.35;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = path.id === 0 ? 8 : 4;
    ctx.beginPath(); path.points.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke();
    ctx.restore();
  }
  // No numbered collision markers: keep the predicted routes clean and unobstructed.
  // First object-ball contact.
  if (pred.firstHit) {
    ctx.save(); ctx.strokeStyle = '#fff0a5'; ctx.lineWidth = 2.2; ctx.shadowColor = '#f6d87a'; ctx.shadowBlur = 9;
    ctx.beginPath(); ctx.arc(pred.firstHit.x, pred.firstHit.y, R + 5, 0, Math.PI*2); ctx.stroke(); ctx.restore();
  }
  // Predicted resting spots retain their ID labels; these are not pocket-entry markers.
  const moved = new Set(pred.paths.filter(p => p.points.length > 1 &&
    p.points.slice(1).some(q => Math.hypot(q.x - p.points[0].x, q.y - p.points[0].y) > 2)).map(p => p.id));
  const darkBallColor = hex => {
    if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return '#26302b';
    const n = parseInt(hex.slice(1), 16), r = Math.round(((n>>16)&255)*0.48), g = Math.round(((n>>8)&255)*0.48), bl = Math.round((n&255)*0.48);
    return 'rgb('+r+','+g+','+bl+')';
  };
  for (const b of pred.finalBalls) {
    if (!moved.has(b.id)) continue;
    const striped = b.id > 8;
    ctx.save(); ctx.globalAlpha = 0.98; ctx.lineWidth = 2;
    ctx.strokeStyle = b.id === 0 ? '#64dcff' : (striped ? colorOf(b.id) : '#f2d28a');
    ctx.setLineDash(striped ? [3,2] : []);
    ctx.beginPath(); ctx.arc(b.x, b.y, R + 6, 0, Math.PI*2);
    if (!striped && b.id !== 0) { ctx.fillStyle = darkBallColor(colorOf(b.id)); ctx.fill(); }
    ctx.stroke(); ctx.setLineDash([]);
    if (striped) {
      ctx.beginPath(); ctx.arc(b.x, b.y, R + 1, 0, Math.PI*2);
      ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1.2; ctx.stroke();
    }
    ctx.fillStyle = striped ? '#fff8e8' : '#ffffff';
    ctx.font = 'bold 9px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(b.id === 0 ? 'W' : String(b.id), b.x, b.y + .4);
    ctx.restore();
  }
  // Ball-type marker at the exact predicted pocket-entry point:
  // solids (1-7 and 8-ball) are filled; stripes (9-15) are hollow.
  for (const p of (pred.pockets || [])) {
    const pocket = Physics.POCKETS[p.pocket]; if (!pocket) continue;
    const x = Number.isFinite(p.x) ? p.x : pocket.x;
    const y = Number.isFinite(p.y) ? p.y : pocket.y;
    const id = Number(p.id);
    const striped = id > 8;
    // Nearly full ball size, but slightly smaller so the pocket marker stays distinct.
    const markerR = Math.max(8, R * 0.92);
    ctx.save(); ctx.globalAlpha = 0.99;
    ctx.shadowColor = id === 0 ? '#64dcff' : colorOf(id);
    ctx.shadowBlur = 7;
    if (id === 0) {
      // Cue-ball scratch: white centre with a clear cyan rim.
      ctx.beginPath(); ctx.arc(x, y, markerR, 0, Math.PI*2);
      ctx.fillStyle = '#f7fbff'; ctx.fill();
      ctx.lineWidth = 2.4; ctx.strokeStyle = '#64dcff'; ctx.stroke();
      ctx.shadowBlur = 0; ctx.strokeStyle = '#168eaf'; ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.moveTo(x-markerR*.38,y-markerR*.38); ctx.lineTo(x+markerR*.38,y+markerR*.38);
      ctx.moveTo(x+markerR*.38,y-markerR*.38); ctx.lineTo(x-markerR*.38,y+markerR*.38); ctx.stroke();
    } else if (striped) {
      // Hollow marker: the table cloth remains visible through the centre.
      ctx.beginPath(); ctx.arc(x, y, markerR, 0, Math.PI*2);
      ctx.lineWidth = 3; ctx.strokeStyle = colorOf(id); ctx.stroke();
      ctx.shadowBlur = 0; ctx.beginPath(); ctx.arc(x, y, markerR-2.2, 0, Math.PI*2);
      ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,255,255,.92)'; ctx.stroke();
    } else {
      // Filled marker for a solid ball; the 8-ball uses a gold rim for contrast.
      ctx.beginPath(); ctx.arc(x, y, markerR, 0, Math.PI*2);
      ctx.fillStyle = id === 8 ? '#17191d' : colorOf(id); ctx.fill();
      ctx.lineWidth = id === 8 ? 2.2 : 1.8;
      ctx.strokeStyle = id === 8 ? '#f2d28a' : 'rgba(255,255,255,.95)'; ctx.stroke();
      ctx.shadowBlur = 0; ctx.beginPath(); ctx.arc(x-markerR*.27, y-markerR*.3, markerR*.2, 0, Math.PI*2);
      ctx.fillStyle = 'rgba(255,255,255,.42)'; ctx.fill();
    }
    ctx.restore();
  }
  // Subtle pocket halo, separate from the ball-type marker above.
  for (const p of (pred.pockets || [])) {
    const pocket = Physics.POCKETS[p.pocket]; if (!pocket) continue;
    ctx.save(); ctx.strokeStyle = 'rgba(255,219,138,.92)'; ctx.lineWidth = 2;
    ctx.shadowColor = '#ffbd54'; ctx.shadowBlur = 6;
    ctx.beginPath(); ctx.arc(pocket.x, pocket.y, pocket.r + 3, 0, Math.PI*2); ctx.stroke(); ctx.restore();
  }
  ctx.restore();
}
__poolAssistUiInit();


/* Pool Assist PRO v8: ghost-ball multi-cushion attack planner.
   Every two degrees and across multiple power levels, the cue is swept around
   the full table. Exact local physics resolves direct shots, cushion kicks,
   banks, multi-rail rebounds and caroms; near-pocket misses receive a fine
   angle/power/spin refinement pass. No safety-only shot is sent. */
const __paAuto = {enabled:false, busy:false, timer:0, token:0, status:'متوقف', lastDecision:null, refineSeeds:[]};
function __paAutoUi() {
  const b = document.getElementById('paAuto'), s = document.getElementById('paAutoStatus');
  if (!b || !s) return;
  b.setAttribute('aria-pressed', __paAuto.enabled ? 'true' : 'false');
  b.textContent = __paAuto.enabled ? '■ إيقاف البوت' : '🤖 Auto Play';
  s.hidden = !__paAuto.enabled;
  s.textContent = __paAuto.status;
}
function __paAutoSetStatus(t) { __paAuto.status = t; __paAutoUi(); }
function __paAutoStop(notify) {
  __paAuto.enabled = false;
  __paAuto.busy = false;
  __paAuto.token++;
  if (__paAuto.timer) clearTimeout(__paAuto.timer);
  __paAuto.timer = 0;
  __paAutoSetStatus('متوقف');
  if (notify) toast('تم إيقاف Auto Play', false);
}
function __paClamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function __paDistPointSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, d2 = dx*dx + dy*dy;
  const t = d2 > 0 ? __paClamp(((px-ax)*dx + (py-ay)*dy) / d2, 0, 1) : 0;
  return Math.hypot(px - (ax + dx*t), py - (ay + dy*t));
}
function __paPathClear(balls, ax, ay, bx, by, ignoreId, clearance) {
  for (const b of balls) {
    if (b.in || b.id === 0 || b.id === ignoreId || (Array.isArray(ignoreId) && ignoreId.includes(b.id))) continue;
    if (__paDistPointSegment(b.x,b.y,ax,ay,bx,by) < clearance) return false;
  }
  return true;
}
function __paAutoTargetIds(snapshot, player=0) {
  if (mode === 'practice') return snapshot.balls.filter(b=>b.id!==0 && b.id!==8 && !b.in).map(b=>b.id);
  return Rules8.targets(snapshot, player);
}
function __paAutoCuePlaces(snapshot, targetIds) {
  const white = snapshot.balls.find(b=>b.id===0 && !b.in);
  if (!white) return [];
  if (!snapshot.ballInHand) return [{x:white.x,y:white.y}];
  const xs = snapshot.kitchen ? [Physics.R+4, 90, 145, 195, 238] : [Physics.R+4, 120, 240, 360, 500, 650, Physics.W-Physics.R-4];
  const ys = [Physics.R+4, 80, 145, 215, 285, 355, 420, Physics.H-Physics.R-4];
  const valid=[];
  for (const x of xs) for (const y of ys) {
    if (!Physics.placeValid(snapshot.balls,x,y,snapshot.kitchen)) continue;
    let best=-10, count=0;
    for (const id of targetIds) {
      const b=snapshot.balls.find(q=>q.id===id&&!q.in); if(!b) continue;
      for (const p of Physics.POCKETS) {
        const ox=p.x-b.x,oy=p.y-b.y,ol=Math.hypot(ox,oy)||1,ux=ox/ol,uy=oy/ol;
        const gx=b.x-ux*(2*Physics.R+.4),gy=b.y-uy*(2*Physics.R+.4);
        if(gx<Physics.R+1||gx>Physics.W-Physics.R-1||gy<Physics.R+1||gy>Physics.H-Physics.R-1)continue;
        if(!__paPathClear(snapshot.balls,b.x,b.y,p.x,p.y,id,2*Physics.R+.5))continue;
        if(!__paPathClear(snapshot.balls,x,y,gx,gy,id,2*Physics.R+.5))continue;
        const dx=gx-x,dy=gy-y,dl=Math.hypot(dx,dy)||1,cut=(dx*ux+dy*uy)/dl;
        if(cut<.12)continue;
        count++; best=Math.max(best,cut-(dl+ol)/1800);
      }
    }
    let clearance=999;
    for(const b of snapshot.balls)if(!b.in&&b.id!==0)clearance=Math.min(clearance,Math.hypot(b.x-x,b.y-y));
    valid.push({p:{x,y},score:best+Math.min(count,8)*.025+clearance*.00012,count});
  }
  valid.sort((a,b)=>b.score-a.score);
  const out=[];
  for(const v of valid){if(out.every(p=>Math.hypot(p.x-v.p.x,p.y-v.p.y)>48))out.push(v.p);if(out.length>=5)break;}
  return out;
}
function __paAngleDir(x,y,a){const c=Math.cos(a),s=Math.sin(a);return{x:x*c-y*s,y:x*s+y*c};}
function __paPowerLevels(distance, bank=false) {
  const base=__paClamp(.105+Math.sqrt(Math.max(40,distance)/1700)*.15+(bank?.025:0),.12,.46);
  return [...new Set([base*.76,base,base*1.24,base*1.46].map(v=>+__paClamp(v,.075,.88).toFixed(3)))];
}
function __paReflectPoint(point, side) {
  const p={x:point.x,y:point.y},L=Physics.R,R=Physics.W-Physics.R,T=Physics.R,B=Physics.H-Physics.R;
  if(side==='left')p.x=2*L-p.x;
  else if(side==='right')p.x=2*R-p.x;
  else if(side==='top')p.y=2*T-p.y;
  else if(side==='bottom')p.y=2*B-p.y;
  return p;
}
function __paRailPointAllowed(side,p) {
  if(side==='left'||side==='right')return p.y>=Physics.C-2&&p.y<=Physics.H-Physics.C+2;
  const a=p.x>=Physics.C-2&&p.x<=Physics.W/2-Physics.S+2;
  const b=p.x>=Physics.W/2+Physics.S-2&&p.x<=Physics.W-Physics.C+2;
  return a||b;
}
function __paRayCrossings(a,b) {
  const dx=b.x-a.x,dy=b.y-a.y,L=Physics.R,R=Physics.W-Physics.R,T=Physics.R,B=Physics.H-Physics.R,raw=[];
  const add=(side,t)=>{if(t>.002&&t<.998)raw.push({side,t,x:a.x+dx*t,y:a.y+dy*t});};
  if(dx>1e-8)add('right',(R-a.x)/dx);else if(dx< -1e-8)add('left',(L-a.x)/dx);
  if(dy>1e-8)add('bottom',(B-a.y)/dy);else if(dy< -1e-8)add('top',(T-a.y)/dy);
  raw.sort((x,y)=>x.t-y.t);
  if(raw.length>1&&Math.abs(raw[0].t-raw[1].t)<.018)return [];
  const hits=[],prior=[];
  for(const h of raw){
    let p={x:h.x,y:h.y};
    // The ray is unfolded; fold each later rail contact through earlier
    // reflections before checking that the physical cushion exists there.
    for(const side of prior)p=__paReflectPoint(p,side);
    if(!__paRailPointAllowed(h.side,p))return [];
    hits.push({side:h.side,t:h.t,x:p.x,y:p.y});prior.push(h.side);
  }
  return hits;
}
const __paRailSequences = [
  ['top'],['bottom'],['left'],['right'],
  ['top','left'],['top','right'],['bottom','left'],['bottom','right']
];
function __paAutoDiversify(list,limit,perTarget) {
  const groups=new Map();
  for(const c of list){const k=String(c.id);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(c);}
  const entries=[...groups.entries()].sort((a,b)=>Math.max(...b[1].map(v=>v.priority))-Math.max(...a[1].map(v=>v.priority)));
  for(const [,arr] of entries)arr.sort((a,b)=>b.priority-a.priority);
  const out=[];let round=0,more=true;
  while(out.length<limit&&more){more=false;for(const [,arr] of entries){if(round<Math.min(arr.length,perTarget)&&out.length<limit){out.push(arr[round]);more=true;}}round++;}
  return out;
}
function __paAutoBreakCandidates(snapshot) {
  const objects=snapshot.balls.filter(b=>b.id!==0&&!b.in);
  if(!objects.length)return[];
  const apex=objects.reduce((a,b)=>b.x<a.x?b:a,objects[0]);
  const rackY=objects.reduce((n,b)=>n+b.y,0)/objects.length;
  // Three legal kitchen locations, seven directions around the rack axis,
  // and three useful break strengths: 63 simulations instead of 180.
  const places=[{x:170,y:Physics.H/2},{x:205,y:Physics.H/2},{x:238,y:Physics.H/2}]
    .filter(p=>Physics.placeValid(snapshot.balls,p.x,p.y,true));
  const offsets=[-.20,-.13,-.065,0,.065,.13,.20],powers=[.72,.86,.98],out=[];
  for(const cp of places){
    const base=Math.atan2(rackY-cp.y,apex.x-cp.x);
    for(const off of offsets){
      const a=base+off,d={x:Math.cos(a),y:Math.sin(a)};
      for(const power of powers)out.push({action:{shot:{dirX:d.x,dirY:d.y,power,spinX:0,spinY:0},cue:myCue().id,cuePos:{x:cp.x,y:cp.y}},geo:0,cut:1,id:-1,pocket:null,kind:4,priority:20-Math.abs(off)*5+power*.15});
    }
  }
  return out;
}
function __paAutoBuildGeometryCandidates(snapshot) {
  if(mode==='match'&&snapshot.isBreak)return __paAutoBreakCandidates(snapshot);
  const practice=mode==='practice';
  const targetIds=__paAutoTargetIds(snapshot,0).filter(id=>id!==8||(!practice&&Rules8.mustCall(snapshot,0)));
  if(!targetIds.length)return[];
  const places=__paAutoCuePlaces(snapshot,targetIds).slice(0,2);if(!places.length)return[];
  const direct=[],banks1=[],banks2=[],combos=[],kicks1=[],kicks2=[];
  const balls=snapshot.balls.filter(b=>!b.in&&b.id!==0);
  const addVariants=(arr,geo,kind,angleScale=1)=>{
    const {cue,target,dirX,dirY,id,pocket,dist,bank=false,cuePos=null,priority=0}=geo;
    const cueDist=Math.hypot(target.x-cue.x,target.y-cue.y);
    const off=__paClamp(Math.atan2(Physics.R*.72,Math.max(32,cueDist))*angleScale,.009,.095);
    const angles=[0,-off*.55,off*.55,-off,off];
    const powers=__paPowerLevels(dist,bank);
    for(const a of angles){const d=__paAngleDir(dirX,dirY,a);for(const p of powers){
      const action={shot:{dirX:d.x,dirY:d.y,power:p,spinX:0,spinY:0},cue:myCue().id};
      if(cuePos)action.cuePos={x:cuePos.x,y:cuePos.y};
      if(!practice&&id===8&&pocket!=null)action.calledPocket=pocket;
      const rank=priority-Math.abs(a)*1.8-Math.abs(p-powers[1])*.055;
      arr.push({action,geo:priority,cut:geo.cut||0,id,pocket,kind,priority:rank});
    }}
  };
  for(const cp of places){
    const cue=cp,cuePos=snapshot.ballInHand?cp:null;
    for(const id of targetIds){
      const target=snapshot.balls.find(b=>b.id===id&&!b.in);if(!target)continue;
      // Direct object-ball pots.
      const directGeom=[];
      for(let pi=0;pi<Physics.POCKETS.length;pi++){
        const pocket=Physics.POCKETS[pi],ox=pocket.x-target.x,oy=pocket.y-target.y,ol=Math.hypot(ox,oy)||1,ux=ox/ol,uy=oy/ol;
        const gx=target.x-ux*(2*Physics.R+.35),gy=target.y-uy*(2*Physics.R+.35);
        if(gx<Physics.R+1||gx>Physics.W-Physics.R-1||gy<Physics.R+1||gy>Physics.H-Physics.R-1)continue;
        if(!__paPathClear(snapshot.balls,target.x,target.y,pocket.x,pocket.y,id,2*Physics.R+.5))continue;
        if(!__paPathClear(snapshot.balls,cue.x,cue.y,gx,gy,id,2*Physics.R+.5))continue;
        const dx=gx-cue.x,dy=gy-cue.y,dl=Math.hypot(dx,dy)||1,cut=(dx*ux+dy*uy)/dl;
        if(cut<.10||dl>1700)continue;
        const total=dl+ol,priority=160+cut*5-total/500;
        directGeom.push({cue,target,dirX:dx/dl,dirY:dy/dl,id,pocket:pi,dist:total,cut,cuePos,priority});
      }
      directGeom.sort((a,b)=>b.priority-a.priority);
      for(const g of directGeom.slice(0,3))addVariants(direct,g,0,1);

      // Object-ball banks: reflect the pocket over one cushion or two adjacent cushions.
      for(let pi=0;pi<Physics.POCKETS.length;pi++)for(const seq of __paRailSequences){
        let image={x:Physics.POCKETS[pi].x,y:Physics.POCKETS[pi].y};for(const side of seq)image=__paReflectPoint(image,side);
        const hits=__paRayCrossings(target,image);if(hits.length<seq.length||!seq.every(side=>hits.some(h=>h.side===side)))continue;
        const first=hits[0];if(!__paPathClear(snapshot.balls,target.x,target.y,first.x,first.y,id,2*Physics.R+.35))continue;
        const bx=image.x-target.x,by=image.y-target.y,bl=Math.hypot(bx,by)||1,ux=bx/bl,uy=by/bl;
        const gx=target.x-ux*(2*Physics.R+.35),gy=target.y-uy*(2*Physics.R+.35);
        if(gx<Physics.R+1||gx>Physics.W-Physics.R-1||gy<Physics.R+1||gy>Physics.H-Physics.R-1)continue;
        if(!__paPathClear(snapshot.balls,cue.x,cue.y,gx,gy,id,2*Physics.R+.35))continue;
        const dx=gx-cue.x,dy=gy-cue.y,dl=Math.hypot(dx,dy)||1,cut=(dx*ux+dy*uy)/dl;
        if(cut<.075||dl>1750)continue;
        const dist=dl+bl,priority=(seq.length===1?101:76)+cut*3.1-dist/(seq.length===1?850:1050);
        addVariants(seq.length===1?banks1:banks2,{cue,target,dirX:dx/dl,dirY:dy/dl,id,pocket:pi,dist,cut,cuePos,bank:true,priority},seq.length===1?1:5,seq.length===1?1.15:1.35);
      }

      // Caroms/combinations. Simulation decides which ball, if any, actually falls.
      const comboGeom=[];
      for(const second of balls){
        if(second.id===id)continue;
        const sx=second.x-target.x,sy=second.y-target.y,sl=Math.hypot(sx,sy)||1,ux=sx/sl,uy=sy/sl;
        const gx=target.x-ux*(2*Physics.R+.35),gy=target.y-uy*(2*Physics.R+.35);
        if(gx<Physics.R+1||gx>Physics.W-Physics.R-1||gy<Physics.R+1||gy>Physics.H-Physics.R-1)continue;
        if(!__paPathClear(snapshot.balls,target.x,target.y,second.x,second.y,[id,second.id],2*Physics.R+.25))continue;
        if(!__paPathClear(snapshot.balls,cue.x,cue.y,gx,gy,id,2*Physics.R+.25))continue;
        const dx=gx-cue.x,dy=gy-cue.y,dl=Math.hypot(dx,dy)||1,cut=(dx*ux+dy*uy)/dl;
        if(cut<.075||dl>1700)continue;
        comboGeom.push({cue,target,dirX:dx/dl,dirY:dy/dl,id,pocket:null,dist:dl+sl,cut,cuePos,priority:53+cut*2.8-(dl+sl)/1200});
      }
      comboGeom.sort((a,b)=>b.priority-a.priority);
      for(const g of comboGeom.slice(0,3))addVariants(combos,g,2,1.35);

      // Cue-ball kick shots: mirror the target through one/two cushions.
      for(const seq of __paRailSequences){
        let image={x:target.x,y:target.y};for(const side of seq)image=__paReflectPoint(image,side);
        const hits=__paRayCrossings(cue,image);if(hits.length<seq.length||!seq.every(side=>hits.some(h=>h.side===side)))continue;
        const first=hits[0];if(!__paPathClear(snapshot.balls,cue.x,cue.y,first.x,first.y,id,2*Physics.R+.3))continue;
        const dx=image.x-cue.x,dy=image.y-cue.y,dl=Math.hypot(dx,dy)||1;
        const priority=(seq.length===1?42:29)-dl/(seq.length===1?1500:1750);
        addVariants(seq.length===1?kicks1:kicks2,{cue,target,dirX:dx/dl,dirY:dy/dl,id,pocket:null,dist:dl,cut:1,cuePos,bank:true,priority},seq.length===1?3:6,seq.length===1?1.4:1.6);
      }
    }
  }
  return [
    ...__paAutoDiversify(direct,42,7),
    ...__paAutoDiversify(banks1,25,5),
    ...__paAutoDiversify(banks2,18,4),
    ...__paAutoDiversify(combos,18,4),
    ...__paAutoDiversify(kicks1,15,3),
    ...__paAutoDiversify(kicks2,12,3)
  ].slice(0,130);
}
/* Multi-cushion ghost-ball search.
   For each legal object ball and each pocket, first compute the correct
   ghost-ball contact point behind the object ball. Then mirror THAT point
   through every nearby table cell so the cue may reach it after 0-4 cushions.
   Every physical segment is checked for blockers and missing cushion mouths;
   the full physics/rules simulation remains the final authority. */
function __paAutoMirrorCoord(value,lo,hi,cell) {
  const span=hi-lo,u=value-lo;
  return lo+cell*span+((Math.abs(cell)%2)===0?u:span-u);
}
function __paAutoFoldCoord(value,lo,hi) {
  const span=hi-lo,cell=Math.floor((value-lo)/span),u=value-lo-cell*span;
  return (Math.abs(cell)%2)===0?lo+u:hi-u;
}
function __paTraceUnfolded(a,b,maxBounces=4) {
  const L=Physics.R,R=Physics.W-Physics.R,T=Physics.R,B=Physics.H-Physics.R;
  const sx=R-L,sy=B-T,dx=b.x-a.x,dy=b.y-a.y,raw=[];
  if(Math.abs(dx)<1e-9&&Math.abs(dy)<1e-9)return[];
  if(Math.abs(dx)>1e-9){
    const lo=Math.min(a.x,b.x),hi=Math.max(a.x,b.x);
    const k0=Math.ceil((lo-L)/sx),k1=Math.floor((hi-L)/sx);
    for(let k=k0;k<=k1;k++){
      const x=L+k*sx,t=(x-a.x)/dx;
      if(t>.002&&t<.998)raw.push({axis:'x',k,t,x,y:a.y+dy*t});
    }
  }
  if(Math.abs(dy)>1e-9){
    const lo=Math.min(a.y,b.y),hi=Math.max(a.y,b.y);
    const k0=Math.ceil((lo-T)/sy),k1=Math.floor((hi-T)/sy);
    for(let k=k0;k<=k1;k++){
      const y=T+k*sy,t=(y-a.y)/dy;
      if(t>.002&&t<.998)raw.push({axis:'y',k,t,x:a.x+dx*t,y});
    }
  }
  raw.sort((u,v)=>u.t-v.t);
  if(raw.length>maxBounces)return null;
  const hits=[];
  for(let i=0;i<raw.length;i++){
    const h=raw[i];
    if(i&&Math.abs(h.t-raw[i-1].t)<.012)return null; // corner/jaw ambiguity
    const point={x:__paAutoFoldCoord(h.x,L,R),y:__paAutoFoldCoord(h.y,T,B)};
    const side=h.axis==='x'?((Math.abs(h.k)%2)===0?'left':'right'):((Math.abs(h.k)%2)===0?'top':'bottom');
    if(!__paRailPointAllowed(side,point))return null;
    hits.push({side,x:point.x,y:point.y,t:h.t});
  }
  return hits;
}
function __paPocketMouthAt(side,point,pocket) {
  const adjacent=(side==='left'&&pocket.x<0)||(side==='right'&&pocket.x>Physics.W)||
    (side==='top'&&pocket.y<0)||(side==='bottom'&&pocket.y>Physics.H);
  return adjacent&&Math.hypot(point.x-pocket.x,point.y-pocket.y)<=Physics.C+Physics.R+18;
}
function __paTraceUnfoldedPocket(a,b,maxBounces=2,pocket) {
  const L=Physics.R,R=Physics.W-Physics.R,T=Physics.R,B=Physics.H-Physics.R;
  const sx=R-L,sy=B-T,dx=b.x-a.x,dy=b.y-a.y,raw=[];
  if(Math.abs(dx)<1e-9&&Math.abs(dy)<1e-9)return null;
  if(Math.abs(dx)>1e-9){
    const lo=Math.min(a.x,b.x),hi=Math.max(a.x,b.x);
    const k0=Math.ceil((lo-L)/sx),k1=Math.floor((hi-L)/sx);
    for(let k=k0;k<=k1;k++){const x=L+k*sx,t=(x-a.x)/dx;if(t>.002&&t<.998)raw.push({axis:'x',k,t,x,y:a.y+dy*t});}
  }
  if(Math.abs(dy)>1e-9){
    const lo=Math.min(a.y,b.y),hi=Math.max(a.y,b.y);
    const k0=Math.ceil((lo-T)/sy),k1=Math.floor((hi-T)/sy);
    for(let k=k0;k<=k1;k++){const y=T+k*sy,t=(y-a.y)/dy;if(t>.002&&t<.998)raw.push({axis:'y',k,t,x:a.x+dx*t,y});}
  }
  raw.sort((u,v)=>u.t-v.t);
  const hits=[];let enteredPocket=false;
  for(let i=0;i<raw.length;i++){
    const h=raw[i];
    if(i&&Math.abs(h.t-raw[i-1].t)<.012)return null;
    const point={x:__paAutoFoldCoord(h.x,L,R),y:__paAutoFoldCoord(h.y,T,B)};
    const side=h.axis==='x'?((Math.abs(h.k)%2)===0?'left':'right'):((Math.abs(h.k)%2)===0?'top':'bottom');
    if(!__paRailPointAllowed(side,point)){
      if(i===raw.length-1&&!enteredPocket&&pocket&&__paPocketMouthAt(side,point,pocket)){enteredPocket=true;continue;}
      return null;
    }
    hits.push({side,x:point.x,y:point.y,t:h.t});
    if(hits.length>maxBounces)return null;
  }
  return hits;
}
function __paAutoSegmentsClear(balls,points,ignoreId,clearance=2*Physics.R+.3) {
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i];
    if(Math.hypot(b.x-a.x,b.y-a.y)<1)continue;
    if(!__paPathClear(balls,a.x,a.y,b.x,b.y,ignoreId,clearance))return false;
  }
  return true;
}
function __paAutoBuildMultiRailKickCandidates(snapshot,limit=252) {
  if(mode==='match'&&snapshot.isBreak)return[];
  const targetIds=__paAutoTargetIds(snapshot,0).filter(id=>id!==8||(!(mode==='practice')&&Rules8.mustCall(snapshot,0)));
  if(!targetIds.length)return[];
  const white=snapshot.balls.find(b=>b.id===0&&!b.in);if(!white)return[];
  const places=snapshot.ballInHand?__paAutoCuePlaces(snapshot,targetIds).slice(0,1):[{x:white.x,y:white.y}];
  const L=Physics.R,R=Physics.W-Physics.R,T=Physics.R,B=Physics.H-Physics.R,diam=2*Physics.R+.55;
  const out=[];
  for(const cp of places){
    for(const id of targetIds){
      const target=snapshot.balls.find(b=>b.id===id&&!b.in);if(!target)continue;
      for(let pi=0;pi<Physics.POCKETS.length;pi++){
        const pocket=Physics.POCKETS[pi],targetPaths=[];
        // Direct object-ball path, if the line to the pocket is unobstructed.
        if(__paPathClear(snapshot.balls,target.x,target.y,pocket.x,pocket.y,id,2*Physics.R+.32)){
          const dx=pocket.x-target.x,dy=pocket.y-target.y,dist=Math.hypot(dx,dy)||1;
          targetPaths.push({dirX:dx/dist,dirY:dy/dist,dist,bounces:0,railKey:'direct'});
        }
        // Also test object-ball banks via every nearby mirrored pocket image.
        // A final cushion-gap crossing is treated as pocket entry, not a rail.
        for(let tx=-1;tx<=1;tx++)for(let ty=-1;ty<=1;ty++){
          if(tx===0&&ty===0)continue;
          const imagePocket={x:__paAutoMirrorCoord(pocket.x,L,R,tx),y:__paAutoMirrorCoord(pocket.y,T,B,ty)};
          const targetHits=__paTraceUnfoldedPocket(target,imagePocket,2,pocket);if(!targetHits)continue;
          const points=[target,...targetHits.map(h=>({x:h.x,y:h.y})),pocket];
          if(!__paAutoSegmentsClear(snapshot.balls,points,id,2*Physics.R+.32))continue;
          const dx=imagePocket.x-target.x,dy=imagePocket.y-target.y,dist=Math.hypot(dx,dy)||1;
          if(dist<2*Physics.R||dist>2100)continue;
          targetPaths.push({dirX:dx/dist,dirY:dy/dist,dist,bounces:targetHits.length,railKey:'obj:'+targetHits.map(h=>h.side).join('/')+':'+tx+','+ty});
        }
        if(!targetPaths.length)continue;
        for(const targetPath of targetPaths){
          // Correct ghost-ball contact point: one ball diameter behind the
          // target along its actual (possibly banked) path toward the pocket.
          const ghost={x:target.x-targetPath.dirX*diam,y:target.y-targetPath.dirY*diam};
          if(ghost.x<L+1||ghost.x>R-1||ghost.y<T+1||ghost.y>B-1)continue;
          const routes=[];
          // Mirror the ghost point around the full table. These cells include
          // direct, one/two/three/four-cushion cue-ball routes.
          for(let ix=-2;ix<=2;ix++)for(let iy=-2;iy<=2;iy++){
            const image={x:__paAutoMirrorCoord(ghost.x,L,R,ix),y:__paAutoMirrorCoord(ghost.y,T,B,iy)};
            const cueHits=__paTraceUnfolded(cp,image,4);if(!cueHits)continue;
            if(cueHits.length!==Math.abs(ix)+Math.abs(iy))continue;
            const cuePoints=[cp,...cueHits.map(h=>({x:h.x,y:h.y})),ghost];
            if(!__paAutoSegmentsClear(snapshot.balls,cuePoints,id,2*Physics.R+.34))continue;
            const dx=image.x-cp.x,dy=image.y-cp.y,dist=Math.hypot(dx,dy)||1;
            if(dist<2*Physics.R||dist>2250)continue;
            const bouncePenalty=cueHits.length*5.5+targetPath.bounces*4.2;
            const routeScore=136-dist/22-targetPath.dist/35-bouncePenalty;
            routes.push({dirX:dx/dist,dirY:dy/dist,dist,bounces:cueHits.length,routeScore,ghost:{...ghost},targetBounces:targetPath.bounces,railKey:targetPath.railKey+'|cue:'+cueHits.map(h=>h.side).join('/')+':'+ix+','+iy});
          }
          if(!routes.length)continue;
          routes.sort((a,b)=>b.routeScore-a.routeScore);
          // Preserve the shortest route in each cushion-count band before
          // filling any spare slots with other distinct paths.
          const routeSet=[];
          for(const test of [r=>r.bounces===0,r=>r.bounces===1,r=>r.bounces>=2]){
            const found=routes.find(test);
            if(found&&!routeSet.includes(found))routeSet.push(found);
          }
          for(const r of routes){if(routeSet.length>=5)break;if(!routeSet.includes(r))routeSet.push(r);}
          for(const route of routeSet){
            const angle=Math.atan2(route.dirY,route.dirX);
            const off=__paClamp(Math.atan2(Physics.R*.48,route.dist),.0025,.018);
            const levels=__paPowerLevels(route.dist+targetPath.dist*.78,true);
            const powers=[levels[1],levels[3]];
            for(const [aOffset,power,powerSlot] of [[0,powers[0],'low'],[0,powers[1],'high']]){
              const a=angle+aOffset,d={x:Math.cos(a),y:Math.sin(a)};
              const action={shot:{dirX:d.x,dirY:d.y,power,spinX:0,spinY:0},cue:myCue().id};
              if(snapshot.ballInHand)action.cuePos={x:cp.x,y:cp.y};
              if(id===8&&mode==='match'&&Rules8.mustCall(snapshot,0))action.calledPocket=pi;
              out.push({action,geo:route.routeScore,cut:1,id,pocket:pi,kind:10,priority:route.routeScore-Math.abs(aOffset)*8-Math.abs(power-powers[0])*2,bounces:route.bounces,objectBounces:route.targetBounces,angleOffset:aOffset,powerSlot,ghost:route.ghost,railKey:route.railKey});
            }
          }
        }
      }
    }
  }
  // Select route families by cushion count: preserve a direct route, a
  // one-cushion kick, and a two-or-more-cushion kick whenever they exist.
  // Two variants per family keep the search broad without exploding runtime.
  const pairs=new Map();
  for(const c of out){
    const pairKey=String(c.id)+':'+String(c.pocket);
    if(!pairs.has(pairKey))pairs.set(pairKey,new Map());
    const routeKey=c.railKey||'direct',routeMap=pairs.get(pairKey);
    if(!routeMap.has(routeKey))routeMap.set(routeKey,[]);
    routeMap.get(routeKey).push(c);
  }
  const queues=[];
  for(const routeMap of pairs.values()){
    const families=[...routeMap.values()];
    for(const group of families)group.sort((a,b)=>b.priority-a.priority);
    const ranked=families.sort((a,b)=>b[0].priority-a[0].priority),chosen=[];
    const take=predicate=>{
      const found=ranked.find(g=>!chosen.includes(g)&&predicate(g[0]));
      if(found)chosen.push(found);
    };
    take(c=>c.bounces===0&&c.objectBounces===0);
    take(c=>c.bounces===1||(c.bounces===0&&c.objectBounces===1));
    take(c=>c.bounces>=2||c.objectBounces>=2);
    take(c=>c.objectBounces>0);
    for(const g of ranked){if(chosen.length>=3)break;if(!chosen.includes(g))chosen.push(g);}
    const pair=[];
    for(const group of chosen.slice(0,3)){
      const low=group.find(c=>c.powerSlot==='low')||group[0];
      const high=group.find(c=>c.powerSlot==='high');
      if(low)pair.push(low);
      if(high)pair.push(high);
    }
    if(pair.length)queues.push(pair);
  }
  const selected=[];let round=0,more=true;
  while(selected.length<limit&&more){more=false;for(const q of queues){if(round<q.length&&selected.length<limit){selected.push(q[round]);more=true;}}round++;}
  return selected;
}
/* Adaptive full-table scan. Correct ghost-ball bank/kick geometries are tested
   first (including four-cushion cue routes), then a broad angular sweep.
   Near misses are refined before the broad scan consumes the turn budget. */
function __paAutoBuildCandidates(snapshot) {
  if(mode==='match'&&snapshot.isBreak)return __paAutoBreakCandidates(snapshot);
  const white=snapshot.balls.find(b=>b.id===0&&!b.in);if(!white)return[];
  const guided=__paAutoBuildGeometryCandidates(snapshot).slice(0,80);
  const multiRailKicks=__paAutoBuildMultiRailKickCandidates(snapshot,252);
  const targetIds=__paAutoTargetIds(snapshot,0).filter(id=>id!==8||(!(mode==='practice')&&Rules8.mustCall(snapshot,0)));
  const places=snapshot.ballInHand?__paAutoCuePlaces(snapshot,targetIds).slice(0,1):[{x:white.x,y:white.y}];
  const out=[],seen=new Set();
  const add=c=>{
    const shot=c.action.shot,angle=(Math.atan2(shot.dirY,shot.dirX)*180/Math.PI+360)%360;
    const cp=c.action.cuePos||white;
    const key=[Math.round(angle*2),Math.round(shot.power*100),Math.round(cp.x/8),Math.round(cp.y/8),Math.round((shot.spinX||0)*8),Math.round((shot.spinY||0)*8)].join(':');
    if(seen.has(key))return;seen.add(key);out.push(c);
  };
  for(const c of guided)add(c);
  for(const c of multiRailKicks)add(c);
  // The primary stage is deliberately ordered before the coarse global scan:
  // this guarantees the precise bank/kick geometries and their near-miss
  // refinements are checked first.
  __paAuto.primaryCount=out.length;
  if(places.length){
    const powers=[.36,.62,.88],angleStep=6;
    for(const cp of places)for(const power of powers)for(let deg=0;deg<360;deg+=angleStep){
      const a=deg*Math.PI/180,d={x:Math.cos(a),y:Math.sin(a)};
      const action={shot:{dirX:d.x,dirY:d.y,power,spinX:0,spinY:0},cue:myCue().id};
      if(snapshot.ballInHand)action.cuePos={x:cp.x,y:cp.y};
      add({action,geo:0,cut:1,id:-1,pocket:null,kind:7,priority:0,scanAngle:deg});
    }
  }
  return out.slice(0,512);
}
function __paAutoPocketDistance(ball) {
  let best=Infinity;
  for(const p of Physics.POCKETS) best=Math.min(best,Math.hypot(ball.x-p.x,ball.y-p.y));
  return best;
}
function __paAutoRememberRefineSeed(snapshot, action, sim, result, meta) {
  if(result.foul || (result.potted||[]).some(id=>id!==0&&id!==8)) return;
  const hit=sim.firstHit;
  if(hit==null || !__paAutoTargetIds(snapshot,0).includes(hit)) return;
  const before=snapshot.balls.find(b=>b.id===hit&&!b.in);
  const after=sim.balls.find(b=>b.id===hit&&!b.in);
  if(!before||!after) return;
  const move=Math.hypot(after.x-before.x,after.y-before.y);
  if(move<5) return;
  const d0=__paAutoPocketDistance(before),d1=__paAutoPocketDistance(after);
  const progress=d0-d1;
  const hitIndex=sim.events.findIndex(e=>e.t==='firstHit');
  const cueKick=sim.events.some((e,i)=>i<hitIndex&&e.t==='cushion'&&e.id===0);
  const targetRail=sim.events.some((e,i)=>i>hitIndex&&e.t==='cushion'&&e.id===hit);
  const angle=Math.atan2(action.shot.dirY,action.shot.dirX);
  // Keep useful first-hit contacts even when the object ball is still far from
  // a pocket: a finer angle/power search may turn a near miss into a pot.
  const score=progress+Math.min(55,move*.075)+(cueKick?22:0)+(targetRail?9:0)-Math.min(240,d1)*.035;
  const seeds=__paAuto.refineSeeds;
  if(seeds.some(x=>x.id===hit&&Math.abs(Math.atan2(Math.sin(x.angle-angle),Math.cos(x.angle-angle)))<.018&&Math.abs(x.power-action.shot.power)<.02)) return;
  seeds.push({id:hit,angle,power:action.shot.power,cuePos:action.cuePos?{...action.cuePos}:null,cueKick,score});
  seeds.sort((a,b)=>b.score-a.score);
  if(seeds.length>5) seeds.length=5;
}
function __paAutoBuildRefineCandidates(seeds) {
  const out=[],offsets=[-1.2,-.5,0,.5,1.2].map(v=>v*Math.PI/180);
  for(const seed of seeds.slice(0,3)){
    const powers=[seed.power*.90,seed.power,seed.power*1.10].map(v=>__paClamp(v,.08,.99));
    const spins=seed.cueKick?[{x:-.25,y:0},{x:0,y:0},{x:.25,y:0}]:[{x:0,y:-.18},{x:0,y:0},{x:0,y:.18}];
    for(const off of offsets){
      const a=seed.angle+off,d={x:Math.cos(a),y:Math.sin(a)};
      for(const power of powers)for(const sp of spins){
        const action={shot:{dirX:d.x,dirY:d.y,power,spinX:sp.x,spinY:sp.y},cue:myCue().id};
        if(seed.cuePos)action.cuePos={...seed.cuePos};
        out.push({action,geo:0,cut:1,id:seed.id,pocket:null,kind:8,priority:18-Math.abs(off)*8-Math.abs(power-seed.power)*3});
      }
    }
  }
  return out;
}
function __paAutoPotential(s,player) {
  const cue=s.balls.find(b=>b.id===0&&!b.in);if(!cue)return{best:0,options:0,banks:0};
  const ids=__paAutoTargetIds(s,player);let best=0,options=0,banks=0;
  for(const id of ids){
    const b=s.balls.find(x=>x.id===id&&!x.in);if(!b)continue;
    for(const p of Physics.POCKETS){
      const ox=p.x-b.x,oy=p.y-b.y,ol=Math.hypot(ox,oy)||1,ux=ox/ol,uy=oy/ol;
      const gx=b.x-ux*(2*Physics.R+.35),gy=b.y-uy*(2*Physics.R+.35);
      if(gx>=Physics.R+1&&gx<=Physics.W-Physics.R-1&&gy>=Physics.R+1&&gy<=Physics.H-Physics.R-1&&__paPathClear(s.balls,b.x,b.y,p.x,p.y,id,2*Physics.R+.5)&&__paPathClear(s.balls,cue.x,cue.y,gx,gy,id,2*Physics.R+.5)){
        const dx=gx-cue.x,dy=gy-cue.y,dl=Math.hypot(dx,dy)||1,cut=(dx*ux+dy*uy)/dl;
        if(cut>.10){options++;best=Math.max(best,cut*1.3-(dl+ol)/1900);}
      }
      for(const seq of __paRailSequences){
        let image={x:p.x,y:p.y};for(const side of seq)image=__paReflectPoint(image,side);
        const hits=__paRayCrossings(b,image);if(hits.length<seq.length||!seq.every(side=>hits.some(h=>h.side===side)))continue;
        const first=hits[0];if(!__paPathClear(s.balls,b.x,b.y,first.x,first.y,id,2*Physics.R+.35))continue;
        const vx=image.x-b.x,vy=image.y-b.y,vl=Math.hypot(vx,vy)||1,tx=b.x-vx/vl*(2*Physics.R+.35),ty=b.y-vy/vl*(2*Physics.R+.35);
        if(!__paPathClear(s.balls,cue.x,cue.y,tx,ty,id,2*Physics.R+.35))continue;
        const dx=tx-cue.x,dy=ty-cue.y,dl=Math.hypot(dx,dy)||1,cut=(dx*vx+dy*vy)/(dl*vl);
        if(cut>.06){options++;banks++;best=Math.max(best,cut*(seq.length===1?1.08:.92)-(dl+vl)/(seq.length===1?2100:2500));}
      }
    }
  }
  return{best:Math.max(0,best),options,banks};
}
function __paAutoScore(snapshot, action, sim, result, meta) {
  const next=result.state,pots=result.potted||[];
  if(next.winner===0||next.done)return 1000000000;
  if(next.winner===1)return -1000000000;
  if(result.foul||pots.includes(0))return -1000000000;
  const objects=pots.filter(id=>id!==0&&id!==8);
  if(snapshot.isBreak){
    let spread=0;for(const b of next.balls){if(b.in||b.id===0)continue;const old=snapshot.balls.find(x=>x.id===b.id);if(old)spread+=Math.hypot(b.x-old.x,b.y-old.y);}
    return 340000+objects.length*155000+(result.keep?85000:0)+Math.min(900,spread)*14+meta.priority*12-action.shot.power*120;
  }
  if(mode==='practice')return objects.length?700000+objects.length*140000+meta.priority*30:-1000000000;
  const group=next.groups[0]||snapshot.groups[0];let own=0,opponent=0;
  if(!group)own=objects.length;
  else for(const id of objects){if(Rules8.groupOf(id)===group)own++;else opponent++;}
  if(pots.includes(8)&&next.winner!==0)return -1000000000;
  if(own===0||!result.keep||next.turn!==0)return -1000000000;
  // Cheap positional estimate used while scanning hundreds of candidates.
  const cue=next.balls.find(b=>b.id===0&&!b.in),ids=__paAutoTargetIds(next,0);
  let open=0,bestPath=Infinity;
  if(cue)for(const id of ids){
    const ball=next.balls.find(b=>b.id===id&&!b.in);if(!ball)continue;
    for(const p of Physics.POCKETS){
      const ox=p.x-ball.x,oy=p.y-ball.y,ol=Math.hypot(ox,oy)||1,ux=ox/ol,uy=oy/ol;
      const gx=ball.x-ux*(2*Physics.R+.35),gy=ball.y-uy*(2*Physics.R+.35);
      if(gx<Physics.R+1||gx>Physics.W-Physics.R-1||gy<Physics.R+1||gy>Physics.H-Physics.R-1)continue;
      if(!__paPathClear(next.balls,ball.x,ball.y,p.x,p.y,id,2*Physics.R+.5))continue;
      if(!__paPathClear(next.balls,cue.x,cue.y,gx,gy,id,2*Physics.R+.5))continue;
      open++;bestPath=Math.min(bestPath,Math.hypot(gx-cue.x,gy-cue.y)+ol);
    }
  }
  let score=1000000+own*180000+opponent*90000+185000;
  score+=Math.min(8,open)*1500-(Number.isFinite(bestPath)?Math.min(900,bestPath)*10:9000);
  score+=meta.priority*28-action.shot.power*145;
  return score;
}
function __paAutoExactFollow(next,limit=12) {
  if(mode!=='match'||next.winner!=null||next.turn!==0)return{score:0,options:0,best:null};
  const half=Math.max(4,Math.floor(limit/2));
  const guided=__paAutoBuildGeometryCandidates(next).slice(0,half);
  const kick=__paAutoBuildMultiRailKickCandidates(next,half);
  const candidates=[...guided,...kick];
  let bestScore=0,options=0,best=null;
  for(const c of candidates){
    try{
      const action={...c.action,shot:{...c.action.shot}};
      const prepared=Rules8.prepare(next,action),simTest=new Physics.Simulation(prepared);
      simTest.strike(action.shot);simTest.runToRest();
      if(Rules8.mustCall(next,0)){
        const e8=simTest.events.find(e=>e.t==='pocket'&&e.id===8);
        if(e8)action.calledPocket=e8.p;
      }
      const result=Rules8.evaluate(next,action,simTest),pots=result.potted||[];
      const own=pots.filter(id=>id!==0&&id!==8&&(!next.groups[0]||Rules8.groupOf(id)===next.groups[0])).length;
      if(result.foul||pots.includes(0)||own===0||!result.keep||result.state.turn!==0)continue;
      options++;
      const opponent=pots.filter(id=>id!==0&&id!==8).length-own;
      const score=result.state.winner===0?10:1+own*.65+opponent*.20+Math.min(0.4,c.priority*.002);
      if(score>bestScore)bestScore=score,best={action,result,stops:result.state.balls.filter(b=>!b.in).map(b=>({id:b.id,x:b.x,y:b.y})),firstHit:simTest.firstHit,potted:[...pots]};
    }catch(e){}
  }
  return{score:bestScore,options,best};
}
function __paAutoDeepScore(snapshot,entry,checkExactFollow=false) {
  let score=entry.baseScore;
  if(mode!=='match'||snapshot.isBreak||entry.result.state.winner===0)return score;
  const next=entry.result.state,follow=__paAutoPotential(next,0),enemy=__paAutoPotential(next,1);
  score+=follow.best*70000+Math.min(12,follow.options)*2100+Math.min(8,follow.banks)*900;
  score-=enemy.best*22000+Math.min(8,enemy.options)*900;
  if(checkExactFollow){
    entry.followPlan=__paAutoExactFollow(next,12);
    score+=entry.followPlan.score*68000+Math.min(10,entry.followPlan.options)*1200;
  }
  return score;
}
function __paAutoThink() {
  if(!__paAuto.enabled||__paAuto.busy||!state||!canAct()||(mode==='match'&&state.turn!==0))return;
  const snapshot=state,token=++__paAuto.token,started=performance.now();
  __paAuto.refineSeeds=[];
  let candidates=__paAutoBuildCandidates(snapshot);
  if(!candidates.length){__paAutoSetStatus(snapshot.isBreak?'تعذّر إعداد ضربة الكسرة':'لا توجد أهداف قانونية للفحص');toast('لم يستطع البوت بدء فحص الطاولة؛ لم ينفّذ ضربة',true);return;}
  __paAuto.busy=true;
  __paAutoSetStatus(snapshot.isBreak?'يخطط للكسرة السريعة…':'بحث هجومي ذكي: خطوط مباشرة ومرتدة + مسح 360°…');
  let index=0,best=null,bestScore=-Infinity,legalPots=0,legalFirstHits=0,cueKickContacts=0,checked=0,refinementAdded=false;
  const kickCandidates=candidates.filter(c=>c.kind===10).length,objectBankCandidates=candidates.filter(c=>(c.objectBounces||0)>0).length;
  const shortlist=[],ruleset=mode==='practice'?Practice:Rules8;
  const budget=snapshot.isBreak?7500:(candidates.length>320?15000:12000);
  const primaryCount=__paAuto.primaryCount||0;
  function remember(c,action,result,score){
    if(snapshot.isBreak||mode==='practice'){
      if(score>bestScore){bestScore=score;best={...c,action,result};}
      return;
    }
    if(score<=0)return;
    shortlist.push({...c,action,result,baseScore:score});
    shortlist.sort((a,b)=>b.baseScore-a.baseScore);
    if(shortlist.length>8)shortlist.length=8;
  }
  function finish(){
    if(token!==__paAuto.token)return;
    if(!snapshot.isBreak&&mode==='match'){
      best=null;bestScore=-Infinity;
      shortlist.sort((a,b)=>b.baseScore-a.baseScore);
      for(let i=0;i<shortlist.length;i++){
        const item=shortlist[i];
        let score=item.baseScore;
        try{score=__paAutoDeepScore(snapshot,item,i<3);}catch(e){}
        if(score>bestScore){bestScore=score;best=item;}
      }
    }
    __paAuto.busy=false;
    const threshold=snapshot.isBreak?300000:(mode==='practice'?700000:850000);
    if(!best||bestScore<threshold){
      const incomplete=index<candidates.length;
      __paAuto.lastDecision={noShot:true,checked,candidateCount:candidates.length,kickCandidates,objectBankCandidates,legalPots,legalFirstHits,cueKickContacts,nearMisses:__paAuto.refineSeeds.length,complete:!incomplete};
      const diagnostic='فُحص '+checked+' احتمالًا · مرشحات ارتداد '+kickCandidates+' · بنوك للكرة الهدف '+objectBankCandidates+' · إصابات قانونية '+legalFirstHits+' · ارتدادات بيضاء مؤكدة '+cueKickContacts+' · فرص تدقيق '+__paAuto.refineSeeds.length;
      __paAutoSetStatus((incomplete?'البحث لم يكتمل · ':'لم تثبت ضربة إدخال · ')+diagnostic);
      toast(incomplete?'انتهت مهلة التحليل؛ لم ينفّذ البوت ضربة غير مؤكدة':'لم تؤكد المحاكاة ضربة هجومية قانونية بعد فحص المسارات والارتدادات؛ لم ينفّذ البوت ضربة دفاعية',true);
      return;
    }
    if(!__paAuto.enabled||state!==snapshot||!canAct()){__paAutoSetStatus('ينتظر حالة الطاولة');return;}
    const action=best.action;
    aim={x:action.shot.dirX,y:action.shot.dirY};spin={x:action.shot.spinX||0,y:action.shot.spinY||0};
    if(action.cuePos)cuePlace={x:action.cuePos.x,y:action.cuePos.y};
    if(action.calledPocket!=null)calledPocket=action.calledPocket;
    power=action.shot.power;updatePower();updateSpin();
    const potted=best.result?.potted||[],group=best.result?.state?.groups?.[0]||snapshot.groups?.[0];
    const ownCount=mode==='practice'?potted.filter(id=>id!==0&&id!==8).length:potted.filter(id=>id!==0&&id!==8&&(!group||Rules8.groupOf(id)===group)).length;
    const opponentCount=potted.filter(id=>id!==0&&id!==8).length-ownCount;
    const description=best.result?.state?.winner===0?'إدخال الكرة السوداء والفوز':snapshot.isBreak?(ownCount?'كسرة ناجحة وإدخال كرات':'تنفيذ كسرة البداية'):opponentCount>0?'إدخال كراتك وإزالة كرة خصم':'إدخال كرة هجومية';
    const routeDetail=best.kind===10?' · ارتداد البيضاء '+(best.bounces||0)+' حاجز · ارتداد الهدف '+(best.objectBounces||0)+' حاجز':'';
    const stopSpots=(best.result?.state?.balls||[]).filter(b=>!b.in).map(b=>({id:b.id,x:b.x,y:b.y}));
    const nextOptions=best.followPlan?.options||0;
    __paAuto.lastDecision={description,checked,kickCandidates,objectBankCandidates,legalPots,legalFirstHits,cueKickContacts,score:bestScore,kind:best.kind,calledPocket:action.calledPocket??null,stopSpots,nextOptions,nextBest:best.followPlan?.best||null,nextStopSpots:best.followPlan?.best?.stops||[]};
    __paAutoSetStatus(description+routeDetail+' · '+checked+' محاكاة · توقّع توقف '+stopSpots.length+' كرة'+(mode==='match'?' · فرص التالية '+nextOptions:'')+(index<candidates.length?' · بحث مختصر':''));
    toast('🤖 '+description+routeDetail,false);
    doShot(action);
  }
  function batch(){
    if(token!==__paAuto.token||!__paAuto.enabled)return;
    if(state!==snapshot||!canAct()){__paAuto.busy=false;__paAutoSetStatus('ينتظر دورك');return;}
    const sliceStarted=performance.now();let done=0;
    while(index<candidates.length&&done<4&&(done===0||performance.now()-sliceStarted<8)&&performance.now()-started<budget){
      const c=candidates[index++];checked++;
      try{
        const action={...c.action,shot:{...c.action.shot}};
        const prepared=ruleset.prepare(snapshot,action),simTest=new Physics.Simulation(prepared);
        simTest.strike(action.shot);simTest.runToRest();
        if(mode==='match'&&Rules8.mustCall(snapshot,0)){
          const e8=simTest.events.find(e=>e.t==='pocket'&&e.id===8);if(e8)action.calledPocket=e8.p;
        }
        const result=ruleset.evaluate(snapshot,action,simTest),pots=result.potted||[];
        if(!result.foul&&!pots.includes(0)&&pots.some(id=>id!==0&&id!==8))legalPots++;
        if(simTest.firstHit!=null&&__paAutoTargetIds(snapshot,0).includes(simTest.firstHit))legalFirstHits++;
        const hitAt=simTest.events.findIndex(e=>e.t==='firstHit');
        if(hitAt>=0&&simTest.events.some((e,i)=>i<hitAt&&e.t==='cushion'&&e.id===0))cueKickContacts++;
        const score=__paAutoScore(snapshot,action,simTest,result,c);
        remember(c,action,result,score);
        if(!snapshot.isBreak)__paAutoRememberRefineSeed(snapshot,action,simTest,result,c);
      }catch(err){}
      done++;
    }
    // Run fine angle/power/spin refinement immediately after precise geometric
    // candidates, before the cheaper but coarser 360-degree scan.
    if(!refinementAdded&&!snapshot.isBreak&&index>=primaryCount){
      refinementAdded=true;
      const refinements=__paAutoBuildRefineCandidates(__paAuto.refineSeeds);
      if(refinements.length){
        candidates.splice(index,0,...refinements);
        __paAutoSetStatus('تدقيق إصابات قريبة: '+refinements.length+' احتمالًا…');
      }
    }
    if(index<candidates.length&&performance.now()-started<budget){
      if(index%12===0)__paAutoSetStatus((snapshot.isBreak?'يحلل الكسرة ':'يفحص الضربات المرتدة والهجومية ')+index+'/'+candidates.length+' · إدخالات '+legalPots);
      __paAuto.timer=setTimeout(batch,0);
    }else finish();
  }
  setTimeout(batch,0);
}
function __paAutoSchedule(){
  if(!__paAuto.enabled||__paAuto.busy)return;
  if(__paAuto.timer)clearTimeout(__paAuto.timer);
  if(!state||state.winner!=null||(mode==='match'&&state.turn!==0)){__paAutoSetStatus('ينتظر دورك');return;}
  __paAutoSetStatus(state.isBreak?'جاهز للكسرة':'جاهز للهجوم');
  __paAuto.timer=setTimeout(function(){__paAuto.timer=0;if(!__paAuto.enabled)return;if(canAct())__paAutoThink();else if(state&&state.winner==null&&(mode!=='match'||state.turn===0))__paAutoSchedule();},260);
}
(function __paAutoInit(){
  const b=document.getElementById('paAuto');if(!b)return;
  b.addEventListener('click',function(e){e.preventDefault();e.stopPropagation();if(__paAuto.enabled){__paAutoStop(true);return;}if(!state){toast('ابدأ مباراة أولاً ثم شغّل Auto Play',true);return;}__paAuto.enabled=true;__paAutoSetStatus('يفحص الطاولة');__paAutoSchedule();});
  __paAutoUi();
})();
  // The live site's drawGuide already paints its native aim/forbidden-ball guides.
  // Add our local JNI prediction after those guides, using the same Canvas transform.
  const __asateerOriginalDrawGuide = drawGuide;
  drawGuide = function(cue, dir = aim, alpha = 1) {
    __asateerOriginalDrawGuide(cue, dir, alpha);
    if (__poolAssist.enabled && alpha > 0.9 && canAct()) {
      __poolAssistDraw(__poolAssistPredict(cue, dir));
    } else if (alpha >= 1) {
      __poolAssistSetEightWarning('');
    }
  };

  // The legacy Auto Play scheduler was called by the old local game's draw/update
  // loop. The live iframe has a different loop, so pulse it only while enabled.
  const __asateerAutoPulse = window.setInterval(function() {
    try {
      if (__paAuto.enabled && state && state.winner == null && canAct()) __paAutoSchedule();
    } catch (e) { console.warn('[Asateer Auto Play]', e); }
  }, 500);
  window.addEventListener('pagehide', function() {
    window.clearInterval(__asateerAutoPulse);
  }, {once:true});
  console.info('[Asateer Pool Assist] connected to the live billiards iframe');
})();
