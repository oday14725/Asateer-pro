// Runtime contract tests for the V46+ Stockfish-to-platform chess bridge.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const source = fs.readFileSync(path.join(__dirname, '../app/src/main/assets/chess_move_adapter.js'), 'utf8');
let sent = [];
const board = Array(64).fill('');
board[52] = 'P'; // e2
board[8] = 'p';  // a7
board[4] = 'k';  // e8
board[60] = 'K'; // e1
const api = {
  game: 'chess',
  chess: { board, turn: 'w', over: null },
  botAction(action) { sent.push(action); }
};
const window = {
  __trix: api,
  setInterval(fn) { this._pulse = fn; return 1; },
  clearInterval() {},
};
const context = { window, console: { info() {} } };
vm.runInNewContext(source, context, { filename: 'chess_move_adapter.js' });
function assert(value, message) {
  if (!value) throw new Error('FAIL: ' + message);
  process.stdout.write('PASS: ' + message + '\n');
}
assert(typeof api.playChessUci === 'function', 'adapter installs playChessUci on the live game API');
assert(api.playChessUci('e2e4') === true, 'a normal UCI move is accepted by the adapter');
assert(sent.length === 1 && sent[0].type === 'move' && sent[0].from === 52 && sent[0].to === 36 && !('promo' in sent[0]), 'normal move uses the platform type/from/to action payload');
assert(api.playChessUci('a7a8q') === false, 'a move from the opponent side is rejected locally');
api.chess.turn = 'b';
assert(api.playChessUci('a7a8q') === true, 'promotion move is accepted on the side to move');
assert(sent.length === 2 && sent[1].type === 'move' && sent[1].from === 8 && sent[1].to === 0 && sent[1].promo === 'q', 'promotion letter is preserved in the platform action payload');
assert(api.playChessUci('a7a8') === false, 'promotion without a UCI promotion letter is rejected');
assert(api.playChessUci('a7a8k') === false, 'unsupported promotion piece is rejected');
assert(api.playChessUci('e2e2') === false, 'zero-length moves are rejected');
assert(api.playChessUci('not-a-move') === false, 'malformed UCI input is rejected');
assert(sent.length === 2, 'rejected inputs never reach the platform action API');
console.log('PASS: chess move adapter runtime contract complete.');
