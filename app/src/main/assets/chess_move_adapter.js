(function asateerChessMoveAdapter(){
  'use strict';
  if (window.__asateerChessMoveAdapterLoaded) return;
  window.__asateerChessMoveAdapterLoaded = true;

  function squareIndex(square) {
    if (!/^[a-h][1-8]$/.test(square)) return -1;
    return (8 - Number(square.charAt(1))) * 8 + square.charCodeAt(0) - 97;
  }

  function getStage() {
    return document.querySelector('.ch-stage:not(.bg-stage)');
  }

  // V38 used the game's own chess controller for this exact operation:
  // it selected the legal move from the current position and then called
  // q.action({type: 'move', from, to, promo?}). V46 originally replaced that
  // stable action route with two synthetic DOM clicks. The live site's
  // exported botAction is the same q.action function used by the game.
  function sendThroughGameAction(api, state, fromIndex, toIndex, promotion) {
    if (typeof api.botAction !== 'function') return null;

    var piece = state.board[fromIndex];
    if (typeof piece !== 'string' || !piece || piece === '.') return false;
    var pieceSide = piece === piece.toUpperCase() ? 'w' : 'b';
    if (pieceSide !== state.turn) return false;

    var isPawnPromotion = piece.toLowerCase() === 'p' &&
      ((toIndex >> 3) === 0 || (toIndex >> 3) === 7);
    if (isPawnPromotion !== !!promotion) return false;
    if (promotion && !/^[qrbn]$/.test(promotion)) return false;

    var action = { type: 'move', from: fromIndex, to: toIndex };
    if (promotion) action.promo = promotion;

    // Match the old V38 controller's action payload exactly. Do not retry via
    // DOM clicks if this call throws: a partially queued action must not send
    // a duplicate move.
    try {
      api.botAction(action);
      return true;
    } catch (_) {
      return false;
    }
  }

  // Compatibility fallback for a site build that does not expose botAction.
  // It uses the highlighted legal destinations and the original board UI.
  function sendThroughBoardControls(uci, fromIndex, toIndex) {
    var stage = getStage();
    if (!stage) return false;
    var fromButton = stage.querySelector('.ch-board button[data-sq="' + fromIndex + '"]');
    if (!fromButton) return false;
    fromButton.click();

    // The game rerenders after selecting a square. Always reacquire nodes.
    stage = getStage();
    if (!stage) return false;
    var toButton = stage.querySelector('.ch-board button[data-sq="' + toIndex + '"]');
    if (!toButton || (!toButton.classList.contains('mv') && !toButton.classList.contains('cap'))) {
      return false;
    }
    toButton.click();

    var promotion = (uci.match(/[qrbn]$/i) || [''])[0].toLowerCase();
    if (promotion) {
      stage = getStage();
      if (!stage) return false;
      var promotionButton = stage.querySelector('[data-ch="promo"][data-p="' + promotion + '"]');
      if (!promotionButton) return false;
      promotionButton.click();
    }
    return true;
  }

  function playUci(uci) {
    var match = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/i.exec(String(uci || '').trim());
    var api = window.__trix;
    if (!match || !api || api.game !== 'chess') return false;

    var state;
    try { state = api.chess; } catch (_) { return false; }
    if (!state || !Array.isArray(state.board) || state.board.length !== 64 || state.over) return false;

    var fromIndex = squareIndex(match[1].toLowerCase());
    var toIndex = squareIndex(match[2].toLowerCase());
    if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return false;

    var promotion = (match[3] || '').toLowerCase();
    var directResult = sendThroughGameAction(api, state, fromIndex, toIndex, promotion);
    if (directResult !== null) return directResult;

    return sendThroughBoardControls(String(uci).trim().toLowerCase(), fromIndex, toIndex);
  }

  function install() {
    var api = window.__trix;
    if (!api || api.game !== 'chess') return;
    if (typeof api.playChessUci !== 'function') {
      try {
        Object.defineProperty(api, 'playChessUci', {
          configurable: true,
          enumerable: false,
          writable: true,
          value: playUci
        });
      } catch (_) { try { api.playChessUci = playUci; } catch (__) {} }
    }
  }

  install();
  // The platform SPA may rebuild the exported API after returning from a room.
  var attempts = 0;
  var pulse = window.setInterval(function(){
    install();
    if (++attempts >= 120) window.clearInterval(pulse);
  }, 500);
  console.info('[Asateer Chess] UCI adapter ready; moves use the platform action API');
})();
