#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const service = fs.readFileSync(path.join(root, 'app/src/main/java/com/asateer/poolassist/WaitingTableMonitorService.java'), 'utf8');
const activity = fs.readFileSync(path.join(root, 'app/src/main/java/com/asateer/poolassist/MainActivity.java'), 'utf8');
const bridge = fs.readFileSync(path.join(root, 'app/src/main/assets/waiting_monitor_bridge.js'), 'utf8');
const gradle = fs.readFileSync(path.join(root, 'app/build.gradle.kts'), 'utf8');
let passed = 0;
function ok(condition, message) {
  if (!condition) throw new Error('FAIL: ' + message);
  passed++;
  process.stdout.write('PASS: ' + message + '\n');
}

// Static checks: one WebSocket remains in the WebView, but none is created by the native monitor.
ok(!/newWebSocket\s*\(|\/ws\/platform|import okhttp3\.WebSocket/.test(service), 'native monitor does not create a second platform WebSocket');
ok(/\/api\/platform\/waiting/.test(service) && /Authorization/.test(service), 'monitor uses authenticated read-only waiting-list HTTP endpoint');
ok(/FAST_POLL_MS\s*=\s*1_000L/.test(service), 'healthy fallback polling interval is one second');
ok(/AtomicBoolean pollInFlight/.test(service) && /compareAndSet\(false, true\)/.test(service), 'single-flight guard prevents overlapping polling requests');
ok(/MAX_RETRY_POLL_MS\s*=\s*30_000L/.test(service), 'network failures back off instead of hammering the server');
ok(/ACTION_REFRESH/.test(service) && /requestImmediateCheck\(/.test(service), 'monitor supports immediate refresh requests');
ok(/public void waitingChanged\(\)/.test(activity), 'MainActivity exposes waiting-event bridge method');
ok(/addEventListener\("platform:waiting"/.test(bridge) && /bridge\.waitingChanged\(\)/.test(bridge), 'existing WebView waiting event triggers immediate native refresh');
ok(/table_state_v31/.test(service) && /count > oldCount/.test(service), 'per-table occupancy changes are tracked and deduplicated');
ok(/DISAPPEARED_NEAR_FULL/.test(service) && /oldCount == capacity - 1/.test(service), 'table disappearing with one seat left produces qualified status notification');
ok(/"tawla"/.test(service) && /"backgammon"/.test(service) && /"billiards"/.test(service) && /"chess"/.test(service), 'supported waiting games include billiards, chess and backgammon aliases');
ok(/versionCode = 49/.test(gradle), 'Android V49 loader retains public waiting notifications');
ok(!/BuddyPresenceManager|configureBuddy|firebase|friend_presence_alerts/i.test(service + bridge) && !/BuddyPresenceManager|configureBuddy|showBuddySettingsDialog|Firebase|firebase/i.test(activity), 'waiting notification monitor contains no friend-link/Firebase implementation');

// Behavioral model of the transition rules used by processTables().
function transitions(previous, current) {
  const alerts = [];
  const next = new Map();
  for (const t of current) {
    if (!t.id || t.count < 1 || t.capacity < 1) continue;
    next.set(t.id, t);
    const old = previous.get(t.id);
    if (!old) alerts.push(['new', t.id]);
    else if (t.count > old.count) alerts.push([t.count >= t.capacity ? 'full' : 'joined', t.id]);
  }
  for (const [id, old] of previous) {
    if (!next.has(id) && old.count > 0 && old.capacity > 0 && old.count === old.capacity - 1) {
      alerts.push(['disappeared-near-full', id]);
    }
  }
  return { next, alerts };
}
let r = transitions(new Map(), [{id:'A', count:1, capacity:2}]);
ok(r.alerts.length === 1 && r.alerts[0][0] === 'new', 'new waiting table triggers one initial alert');
let r2 = transitions(r.next, [{id:'A', count:2, capacity:2}]);
ok(r2.alerts.length === 1 && r2.alerts[0][0] === 'full', 'occupancy increase to capacity triggers a full-table alert');
let r3 = transitions(r.next, []);
ok(r3.alerts.length === 1 && r3.alerts[0][0] === 'disappeared-near-full', 'room disappearing with only one vacancy left is flagged once');
let r4 = transitions(r.next, [{id:'A', count:1, capacity:2}]);
ok(r4.alerts.length === 0, 'unchanged waiting table does not repeat notifications');
let r5 = transitions(r.next, [{id:'A', count:2, capacity:4}]);
ok(r5.alerts.length === 1 && r5.alerts[0][0] === 'joined', 'increase that does not fill the room reports a joined player');

process.stdout.write(`\n${passed} waiting-monitor checks passed.\n`);
