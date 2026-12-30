(function asateerLiveBilliardsBridge(){
  'use strict';
  if (window.__asateerLiveBilliardsBridgeInstalled) return;
  window.__asateerLiveBilliardsBridgeInstalled = true;

  var cssText = "\n#scr-game #poolAssistUi{position:absolute;z-index:18;top:10px;left:10px;display:flex;flex-direction:column;align-items:flex-start;gap:6px;direction:rtl;pointer-events:none;max-width:min(52vw,260px);font-family:Arial,sans-serif;touch-action:none}\n#scr-game #poolAssistUi>*{pointer-events:auto}\n#scr-game #paHead{display:flex;align-items:center;gap:4px;max-width:100%}\n#scr-game #paToggle{border:1.4px solid #e6c16f;border-radius:999px;padding:7px 12px;background:linear-gradient(180deg,rgba(49,31,17,.96),rgba(12,9,7,.96));color:#ffe8b1;font-weight:900;font-size:12px;line-height:1.1;box-shadow:0 3px 12px #0009,inset 0 1px #fff3;white-space:nowrap;touch-action:manipulation}\n#scr-game #paToggle[aria-pressed=\"true\"]{background:linear-gradient(180deg,#e9c36c,#8b5b1d);color:#211306;border-color:#fff0bf}\n#scr-game #paDrag,#scr-game #paCollapse{width:25px;height:25px;flex:none;border:1px solid rgba(230,193,111,.85);border-radius:8px;background:rgba(15,10,7,.94);color:#ffe8b1;font-weight:900;font-size:16px;line-height:1;display:grid;place-items:center;padding:0;box-shadow:0 2px 7px #0008;touch-action:none}\n#scr-game #paDrag{cursor:move;letter-spacing:-2px}\n#scr-game #paAuto{width:100%;box-sizing:border-box;border:1px solid rgba(122,226,166,.78);border-radius:10px;padding:7px 10px;background:linear-gradient(180deg,rgba(20,55,37,.96),rgba(8,24,18,.96));color:#d7ffe7;font:900 11px Arial,sans-serif;line-height:1.15;box-shadow:0 3px 10px #0008;white-space:nowrap;touch-action:manipulation}\n#scr-game #paAuto[aria-pressed=\"true\"]{background:linear-gradient(180deg,#e4b95e,#8b5b1d);color:#211306;border-color:#fff0bf}\n#scr-game #paAutoStatus{box-sizing:border-box;width:100%;padding:5px 8px;border:1px solid rgba(122,226,166,.45);border-radius:8px;background:rgba(8,24,18,.9);color:#d7ffe7;font:700 10px Arial,sans-serif;text-align:center;box-shadow:0 2px 8px #0007}\n#scr-game #paAutoStatus[hidden]{display:none!important}\n\n#scr-game #paPanel{display:grid;grid-template-columns:auto minmax(72px,1fr);align-items:center;gap:5px 8px;padding:7px 9px;border:1px solid rgba(230,193,111,.68);border-radius:11px;background:rgba(15,10,7,.88);color:#f5e6c5;font-size:10px;box-shadow:0 3px 12px #0008;backdrop-filter:blur(5px)}\n#scr-game #paPanel[hidden]{display:none!important}\n#scr-game #paPanel label{white-space:nowrap;font-weight:800}\n#scr-game #paPower{width:100%;min-width:76px;height:18px;margin:0;accent-color:#e6c16f;touch-action:pan-x}\n#scr-game #paValue{grid-column:1/-1;text-align:center;color:#ffe0a0;font-weight:800;font-size:10px;direction:rtl}\n#scr-game #paLegend{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:5px 8px;align-items:center;color:#e8dfcf;font-size:9px}\n#scr-game #paLegend span{display:inline-flex;align-items:center;gap:3px;white-space:nowrap}\n#scr-game #paLegend i{display:inline-block;width:9px;height:9px;border-radius:50%}#scr-game #paLegend .pa-stripe-mark{background:transparent!important;border-width:2px!important}#scr-game #paLegend .pa-solid-mark{border:1px solid #fff0bd!important}\n@media(max-height:520px){#scr-game #poolAssistUi{top:5px;left:5px;gap:4px}#scr-game #paToggle{padding:5px 9px;font-size:10px}#scr-game #paPanel{padding:5px 7px;gap:3px 6px}#scr-game #paDrag,#scr-game #paCollapse{width:22px;height:22px}}\n/* Collapsed mode keeps only the + button visible over the table. */\n#scr-game #poolAssistUi.pa-collapsed{width:auto;max-width:none;gap:0}\n#scr-game #poolAssistUi.pa-collapsed #paHead{gap:0}\n#scr-game #poolAssistUi.pa-collapsed #paHead>*:not(#paCollapse),\n#scr-game #poolAssistUi.pa-collapsed>#paAuto,\n#scr-game #poolAssistUi.pa-collapsed>#paAutoStatus,\n#scr-game #poolAssistUi.pa-collapsed>#paPanel{display:none!important}\n#scr-game #poolAssistUi.pa-collapsed #paCollapse{width:36px;height:36px;border-radius:50%;font-size:21px;background:linear-gradient(180deg,rgba(49,31,17,.98),rgba(12,9,7,.98));box-shadow:0 3px 12px #000b}\n/* Persistent, non-interactive warning for a predicted losing 8-ball pocket. */\n#scr-game #paEightWarning{position:absolute;z-index:24;top:10px;left:50%;transform:translateX(-50%);width:max-content;max-width:calc(100% - 24px);box-sizing:border-box;padding:9px 13px;border:1.5px solid rgba(255,215,130,.98);border-radius:12px;background:linear-gradient(180deg,rgba(110,18,22,.97),rgba(36,5,9,.97));color:#fff3dc;font:900 12px/1.35 Arial,sans-serif;text-align:center;direction:rtl;text-shadow:0 1px 2px #000;box-shadow:0 4px 16px rgba(0,0,0,.62),0 0 0 2px rgba(0,0,0,.22);pointer-events:none}\n#scr-game #paEightWarning[hidden]{display:none!important}\n@media(max-height:520px){#scr-game #paEightWarning{top:5px;padding:6px 9px;font-size:11px}}\n";
  var uiMarkup = "<div id=\"paEightWarning\" role=\"alert\" aria-live=\"assertive\" hidden></div>" + "<div id=\"poolAssistUi\" aria-label=\"مساعد البلياردو الاحترافي\">\n        <div id=\"paHead\">\n          <button id=\"paToggle\" type=\"button\" aria-pressed=\"true\">🎯 المسارات الاحترافية: ON</button>\n          <button id=\"paDrag\" type=\"button\" title=\"اسحب لتحريك القائمة\" aria-label=\"تحريك القائمة\">⠿</button>\n          <button id=\"paCollapse\" type=\"button\" title=\"إخفاء لوحة الإعدادات\" aria-label=\"إخفاء لوحة الإعدادات\" aria-expanded=\"true\">−</button>\n        </div>\n        <button id=\"paAuto\" type=\"button\" aria-pressed=\"false\" title=\"تشغيل البوت حتى توقفه\">🤖 Auto Play</button>\n        <div id=\"paAutoStatus\" hidden>متوقف</div>\n        <div id=\"paPanel\">\n          <label for=\"paPower\">قوة التوقع</label>\n          <input id=\"paPower\" type=\"range\" min=\"10\" max=\"100\" step=\"5\" value=\"100\">\n          <div id=\"paValue\">100% · محاكاة الفيزياء</div>\n          <div id=\"paLegend\">\n            <span><i style=\"background:#64dcff\"></i> البيضاء</span>\n            <span><i class=\"pa-solid-mark\" style=\"background:#d9a83f;border:1px solid #fff0bd;box-sizing:border-box\"></i> سادة</span>\n            <span><i class=\"pa-stripe-mark\" style=\"background:transparent;border:2px solid #d9a83f;box-sizing:border-box\"></i> مخططة</span>\n            <span><i style=\"background:#9df2b3\"></i> توقف</span>\n          </div>\n        </div>\n      </div>";
  var hooked = new WeakMap();
  var attempts = new WeakMap();
  var source = window.__asateerPoolAssistSource || '';

  function log(message, error) {
    try { console[error ? 'warn' : 'info']('[Asateer Live Billiards] ' + message); } catch (_) {}
  }

  function injectCode(frame, doc, win) {
    if (!source) { log('assistant source asset is empty', true); return false; }
    if (win.__asateerLivePoolAssistInstalled) return true;
    try {
      // eval runs in the child realm, where the srcdoc game's top-level lexical
      // declarations (state, ctx, aim, Physics, Rules8...) are visible to the IIFE.
      win.eval(source);
      if (win.__asateerLivePoolAssistInstalled) return true;
    } catch (e) {
      log('child eval was blocked; trying a nonce-aware script element: ' + e, true);
    }
    try {
      var script = doc.createElement('script');
      script.type = 'text/javascript';
      script.textContent = source;
      var nonceScript = doc.querySelector('script[nonce]');
      if (nonceScript) script.setAttribute('nonce', nonceScript.nonce || nonceScript.getAttribute('nonce'));
      (doc.body || doc.documentElement).appendChild(script);
      if (win.__asateerLivePoolAssistInstalled) return true;
    } catch (e2) {
      log('script-element injection failed: ' + e2, true);
    }
    return !!win.__asateerLivePoolAssistInstalled;
  }

  function tryInstall(frame, attempt) {
    if (!frame || !frame.isConnected || !frame.classList || !frame.classList.contains('bl-frame')) return;
    var doc, win;
    try { win = frame.contentWindow; doc = frame.contentDocument; }
    catch (e) { if (attempt < 50) window.setTimeout(function(){tryInstall(frame, attempt + 1);}, 180); return; }
    if (!doc || !win) {
      if (attempt < 50) window.setTimeout(function(){tryInstall(frame, attempt + 1);}, 180);
      return;
    }
    if (hooked.get(frame) === doc || doc.__asateerLiveBilliardsBridgeReady) return;
    var scr = doc.getElementById('scr-game');
    var stage = doc.getElementById('stage');
    if (!scr || !stage || !doc.getElementById('c') || typeof win.drawGuide !== 'function' ||
        typeof win.canAct !== 'function' || !win.PoolEngine) {
      if (attempt < 50) window.setTimeout(function(){tryInstall(frame, attempt + 1);}, 180);
      return;
    }
    try {
      if (!doc.getElementById('asateer-live-pool-assist-css')) {
        var style = doc.createElement('style');
        style.id = 'asateer-live-pool-assist-css';
        style.textContent = cssText;
        (doc.head || doc.documentElement).appendChild(style);
      }
      if (!doc.getElementById('poolAssistUi')) stage.insertAdjacentHTML('beforeend', uiMarkup);
      doc.__asateerLiveBilliardsBridgeReady = true;
      if (injectCode(frame, doc, win)) {
        hooked.set(frame, doc);
        log('native pool assistant injected into live srcdoc iframe');
      } else {
        delete doc.__asateerLiveBilliardsBridgeReady;
        log('assistant source did not execute; check WebView/CSP logs', true);
      }
    } catch (e3) {
      delete doc.__asateerLiveBilliardsBridgeReady;
      log('could not prepare live pool UI: ' + e3, true);
      if (attempt < 50) window.setTimeout(function(){tryInstall(frame, attempt + 1);}, 250);
    }
  }

  function watch(node) {
    if (!node || node.nodeType !== 1) return;
    if (node.matches && node.matches('iframe.bl-frame')) {
      node.addEventListener('load', function(){ tryInstall(node, 0); });
      tryInstall(node, 0);
    }
    if (node.querySelectorAll) node.querySelectorAll('iframe.bl-frame').forEach(function(frame){ watch(frame); });
  }

  var observer = new MutationObserver(function(records) {
    records.forEach(function(record) {
      record.addedNodes.forEach(watch);
    });
  });
  observer.observe(document.documentElement || document, {childList:true, subtree:true});
  document.querySelectorAll('iframe.bl-frame').forEach(watch);
  // A short-lived fallback covers pages that append the iframe before the observer
  // attaches or replace its srcdoc without replacing the iframe element.
  var ticks = 0;
  var pulse = window.setInterval(function(){
    ticks++;
    document.querySelectorAll('iframe.bl-frame').forEach(function(frame){ tryInstall(frame, 0); });
    if (ticks >= 240) window.clearInterval(pulse);
  }, 500);
  log('watching for live billiards iframe');
})();
