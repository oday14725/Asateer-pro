const fs = require('fs');
const vm = require('vm');
const path = require('path');
const htmlPath = path.join(__dirname, '../tools/reference/legacy_game_pool_assist_v44.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const marker = '/* برامج الطاولات (صاحب اللعبة، 2026-12-21)';
const at = html.indexOf(marker);
if (at < 0) throw new Error('R6Nodes module is missing');
const open = html.lastIndexOf('<script>', at);
const close = html.indexOf('</script>', at);
if (open < 0 || close < 0) throw new Error('R6Nodes script wrapper is missing');
const source = html.slice(open + '<script>'.length, close);

let openedUrl = '';
class MockWebSocket {
  constructor(url) {
    openedUrl = String(url);
    this.readyState = 0;
    setTimeout(() => {
      this.readyState = 1;
      this.onopen && this.onopen({});
    }, 0);
  }
  close() { this.readyState = 3; }
}
const window = {
  location: { href: 'https://alasatergames.com/platform/', protocol: 'https:' },
  document: { hidden: false },
  WebSocket: MockWebSocket,
  __r6Kicked: false
};
vm.runInNewContext(source, { window, URL, Promise, Date, setTimeout, clearTimeout, JSON, String, Number, Object, Error });
const N = window.R6Nodes;
const ok = (condition, message) => { if (!condition) throw new Error(message); console.log('PASS ' + message); };
const id = 'p1' + 'a'.repeat(24);
ok(N.of(id) === 'p1', 'room IDs identify their table node');
ok(N.path('/api/platform/action', { roomId: id }) === '/n/p1/api/platform/action', 'table actions route to the owning node');
ok(N.path('/api/platform/leave', { roomId: id }) === '/n/p1/api/platform/leave', 'leave routes to the owning node');
ok(N.path('/api/platform/resume', { roomId: id }) === '/n/p1/api/platform/resume', 'resume routes to the owning node');
ok(N.path('/api/platform/invite', { roomId: id }) === '/n/p1/api/platform/invite', 'invites route to the owning node');
ok(N.path('/api/platform/rooms', {}) === '/api/platform/rooms', 'non-table lobby requests stay on the main platform');

(async () => {
  let room = null;
  const requests = [];
  N.init({ token: () => 'test-token', room: () => room, onRoom: r => { room = r; }, onDown: () => {}, onMessage: () => {} });
  const post = async (url, body) => {
    requests.push({ url, body });
    if (url === '/api/platform/join') return { node: 'p1', nodePass: 'node-pass' };
    if (url === '/n/p1/api/platform/join') return { room: { id, status: 'WAITING', game: 'trix', players: [] } };
    throw new Error('unexpected POST ' + url);
  };
  const get = async (url) => {
    requests.push({ url });
    if (url === '/n/p1/api/platform/current') return { room };
    return { room: null };
  };
  const result = await N.join(post, { game: 'trix', entry: 0 }, get);
  ok(result.room && result.room.id === id, 'two-step join completes on the assigned node');
  ok(requests[0].body.nodes === 1, 'main platform is asked to select a node');
  ok(requests[1].body.nodePass === 'node-pass', 'node pass is forwarded only to the assigned node');
  ok(openedUrl.includes('/n/p1/ws/platform') && openedUrl.includes('token=test-token'), 'node WebSocket opens with the authenticated session');
  ok(N.up('p1'), 'node WebSocket is marked live after opening');
  const current = await N.current(get, room);
  ok(current.room && requests.some(r => r.url === '/n/p1/api/platform/current'), 'current-room lookup queries the owning node first');
  ok(N.skipMain(room, room), 'duplicate main-platform snapshot is ignored while node socket is live');
  ok(N.isLive(room, false), 'live-room state reflects the node socket');
  console.log('\nAll R6Nodes V38 checks passed.');
})().catch(err => { console.error(err); process.exitCode = 1; });
