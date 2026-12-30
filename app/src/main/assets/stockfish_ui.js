(function () {
  'use strict';
  if (window.__poolAssistStockfishUiLoaded) return;
  window.__poolAssistStockfishUiLoaded = true;

  var enabled = false;
  var busy = false;
  var engineAvailable = false;
  var depth = 15;
  var pendingId = -1;
  var pendingKey = '';
  var lastSentKey = '';
  var panelId = 'poolassist-stockfish-panel';

  var css = document.createElement('style');
  css.textContent = `
    #${panelId}{width:min(calc(100% - 20px),460px);box-sizing:border-box;margin:7px auto 10px;padding:9px 11px;border:1px solid rgba(240,199,102,.55);border-radius:13px;background:linear-gradient(145deg,rgba(25,31,42,.97),rgba(12,18,27,.97));box-shadow:0 5px 15px rgba(0,0,0,.28);color:#f6e8c5;direction:rtl;font-family:inherit;display:grid;gap:7px;position:relative;z-index:5}
    #${panelId} .sf-head{display:flex;align-items:center;justify-content:space-between;gap:8px;font-weight:800;font-size:.83rem}
    #${panelId} .sf-mark{color:#e9c46a;font-size:.7rem;letter-spacing:.06em;direction:ltr}
    #${panelId} .sf-row{display:flex;align-items:center;gap:7px}
    #${panelId} select,#${panelId} button{min-height:36px;border-radius:9px;border:1px solid rgba(240,199,102,.42);font:700 .76rem/1.2 system-ui,sans-serif;box-sizing:border-box}
    #${panelId} select{flex:1;min-width:0;background:#111b29;color:#fff;padding:0 9px;direction:rtl}
    #${panelId} button{padding:0 12px;color:#fff;background:#344253;white-space:nowrap}
    #${panelId} button.sf-start{background:linear-gradient(180deg,#37a965,#1c7142);border-color:#78d69b;flex:1}
    #${panelId} button.sf-stop{background:linear-gradient(180deg,#b34d45,#7b2828);border-color:#f08b7f;flex:1}
    #${panelId} button:disabled{opacity:.45}
    #${panelId} .sf-status{font-size:.69rem;color:#c8c1b3;min-height:15px;line-height:1.35}
    #${panelId} .sf-status.ok{color:#9fe0b2} #${panelId} .sf-status.bad{color:#ff9e91}
  `;
  (document.head || document.documentElement).appendChild(css);

  function setStatus(message, kind) {
    var el = document.querySelector('#' + panelId + ' .sf-status');
    if (!el) return;
    el.textContent = message || '';
    el.className = 'sf-status' + (kind ? ' ' + kind : '');
  }

  function syncButtons() {
    var toggle = document.querySelector('#' + panelId + ' .sf-toggle');
    var install = document.querySelector('#' + panelId + ' .sf-install');
    if (toggle) {
      toggle.textContent = enabled ? 'إيقاف اللعب الآلي' : 'تشغيل Stockfish';
      toggle.className = enabled ? 'sf-stop sf-toggle' : 'sf-start sf-toggle';
      toggle.disabled = !engineAvailable;
    }
    if (install) install.textContent = engineAvailable ? 'المحرك مدمج' : 'المحرك غير موجود';
  }

  function getPosition() {
    try {
      if (!window.__trix || window.__trix.game !== 'chess') return null;
      var state = window.__trix.chess;
      var stage = document.querySelector('.ch-stage:not(.bg-stage)');
      if (!state || !Array.isArray(state.board) || state.board.length !== 64 || !stage) return null;
      return {
        state: state,
        mySide: stage.getAttribute('data-me'),
        roomId: (window.__room && window.__room() && window.__room().id) || 'chess-room'
      };
    } catch (_) { return null; }
  }

  function toFen(state) {
    var rows = [];
    for (var r = 0; r < 8; r++) {
      var row = '', empty = 0;
      for (var c = 0; c < 8; c++) {
        var piece = state.board[r * 8 + c] || '';
        if (!piece) empty++;
        else {
          if (empty) { row += String(empty); empty = 0; }
          row += piece;
        }
      }
      if (empty) row += String(empty);
      rows.push(row);
    }
    var castle = state.castle || {};
    var rights = ['K', 'Q', 'k', 'q'].filter(function (key) { return !!castle[key]; }).join('') || '-';
    var ep = Number.isInteger(state.ep) && state.ep >= 0 && state.ep < 64
      ? String.fromCharCode(97 + (state.ep & 7)) + String(8 - (state.ep >> 3))
      : '-';
    var half = Number.isFinite(Number(state.half)) ? Math.max(0, Number(state.half)) : 0;
    var full = Number.isFinite(Number(state.full)) ? Math.max(1, Number(state.full)) : 1;
    return rows.join('/') + ' ' + state.turn + ' ' + rights + ' ' + ep + ' ' + half + ' ' + full;
  }

  function currentKey(position, fen) {
    return String(position.roomId) + '|' + fen;
  }

  function requestMove() {
    if (!enabled || !engineAvailable || busy) return;
    var position = getPosition();
    if (!position || position.state.over || position.state.turn !== position.mySide) return;
    var fen = toFen(position.state);
    var key = currentKey(position, fen);
    if (key === lastSentKey || key === pendingKey) return;

    busy = true;
    pendingKey = key;
    setStatus('Stockfish يحلل الوضع الحالي…', 'ok');
    try {
      pendingId = Number(window.AndroidStockfish.analyze(fen, depth));
      if (!Number.isFinite(pendingId) || pendingId < 0) {
        busy = false;
        pendingKey = '';
        setStatus('تعذّر إرسال الوضع إلى المحرك', 'bad');
      }
    } catch (error) {
      busy = false;
      pendingKey = '';
      setStatus('تعذّر الاتصال بالمحرك: ' + String(error), 'bad');
    }
  }

  window.__stockfishEngineStatus = function (ok, message) {
    if (!ok && String(message || '').indexOf('تم إيقاف') === 0) {
      busy = false;
      pendingId = -1;
      pendingKey = '';
    } else if (!ok && busy) {
      busy = false;
      pendingId = -1;
      pendingKey = '';
    }
    setStatus(message, ok ? 'ok' : 'bad');
    syncButtons();
  };

  window.__stockfishBestMove = function (requestId, move) {
    if (!enabled || Number(requestId) !== pendingId) return;
    var position = getPosition();
    if (!position || position.state.over || position.state.turn !== position.mySide) {
      busy = false;
      pendingId = -1;
      pendingKey = '';
      return;
    }
    var fen = toFen(position.state);
    var key = currentKey(position, fen);
    if (key !== pendingKey) {
      busy = false;
      pendingId = -1;
      pendingKey = '';
      return;
    }
    var accepted = false;
    try {
      accepted = !!(window.__trix && window.__trix.playChessUci && window.__trix.playChessUci(String(move)));
    } catch (_) { accepted = false; }
    busy = false;
    pendingId = -1;
    lastSentKey = key;
    pendingKey = '';
    if (accepted) setStatus('تم إرسال النقلة: ' + String(move), 'ok');
    else setStatus('رفضت اللعبة النقلة؛ أوقفنا المحاولة لتجنب التكرار', 'bad');
  };

  function createPanel() {
    if (!window.__trix || window.__trix.game !== 'chess') return;
    var line = document.querySelector('.ch-turnline');
    if (!line || document.getElementById(panelId)) return;
    var panel = document.createElement('section');
    panel.id = panelId;
    panel.innerHTML = `
      <div class="sf-head"><span>محرك الشطرنج</span><span class="sf-mark">STOCKFISH · UCI</span></div>
      <div class="sf-row">
        <label for="sf-depth" style="font-size:.72rem;white-space:nowrap">عمق البحث</label>
        <select id="sf-depth" aria-label="عمق البحث">
          <option value="8">8</option><option value="10">10</option><option value="12">12</option>
          <option value="15" selected>15</option><option value="18">18</option><option value="20">20</option>
          <option value="24">24</option><option value="28">28</option>
          <option value="30">30</option><option value="32">32</option><option value="35">35</option>
          <option value="40">40</option><option value="45">45</option><option value="50">50</option>
        </select>
        <button type="button" class="sf-install">فحص المحرك</button>
      </div>
      <div class="sf-row"><button type="button" class="sf-start sf-toggle">تشغيل Stockfish</button></div>
      <div class="sf-status">يعمل المحرك فقط عندما يحين دورك</div>`;
    line.insertAdjacentElement('afterend', panel);

    var depthSelect = panel.querySelector('#sf-depth');
    depthSelect.addEventListener('change', function () {
      depth = Math.max(1, Math.min(50, Number(depthSelect.value) || 15));
      if (enabled) {
        setStatus('تم تحديث العمق؛ سيُستخدم في نقلة دورك التالية', 'ok');
      }
    });

    panel.querySelector('.sf-install').addEventListener('click', function (event) {
      event.preventDefault(); event.stopPropagation();
      engineAvailable = !!(window.AndroidStockfish && window.AndroidStockfish.isAvailable());
      syncButtons();
      setStatus(engineAvailable ? 'المحرك موجود داخل التطبيق' : 'أضف libstockfish.so إلى jniLibs/arm64-v8a ثم أعد البناء', engineAvailable ? 'ok' : 'bad');
    });

    panel.querySelector('.sf-toggle').addEventListener('click', function (event) {
      event.preventDefault(); event.stopPropagation();
      if (enabled) {
        enabled = false;
        busy = false;
        pendingId = -1;
        pendingKey = '';
        lastSentKey = '';
        try { if (window.AndroidStockfish) window.AndroidStockfish.stop(); } catch (_) { }
        setStatus('تم إيقاف اللعب الآلي', '');
      } else {
        engineAvailable = !!(window.AndroidStockfish && window.AndroidStockfish.isAvailable());
        if (!engineAvailable) {
          setStatus('المحرك غير مضمّن في هذه النسخة؛ أضفه إلى jniLibs/arm64-v8a وأعد البناء', 'bad');
        } else {
          enabled = true;
          busy = false;
          pendingId = -1;
          pendingKey = '';
          lastSentKey = '';
          setStatus('تم تفعيل البوت؛ سينتظر دورك إذا كان الخصم يلعب', 'ok');
          requestMove();
        }
      }
      syncButtons();
    });

    engineAvailable = !!(window.AndroidStockfish && window.AndroidStockfish.isAvailable());
    syncButtons();
    setStatus(engineAvailable ? 'المحرك جاهز — اختر العمق ثم شغّل البوت' : 'المحرك غير مضمّن في APK الحالي', engineAvailable ? 'ok' : 'bad');
  }

  function poll() {
    createPanel();
    requestMove();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', poll, { once: true });
  } else poll();
  new MutationObserver(poll).observe(document.documentElement, { childList: true, subtree: true });
  window.setInterval(poll, 450);
})();
