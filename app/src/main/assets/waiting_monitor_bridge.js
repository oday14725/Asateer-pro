/* Native background notifications for public waiting tables only. */
(function () {
  if (window.__asateerWaitingMonitorBridge) return;
  window.__asateerWaitingMonitorBridge = true;
  var lastToken = "", lastRoom = "", lastSent = 0;

  function syncSession(force) {
    try {
      var bridge = window.AndroidWaitingMonitor;
      if (!bridge || typeof bridge.updateSession !== "function") return;
      var token = localStorage.getItem("poker_token") || "";
      if (!token) {
        if (lastToken && typeof bridge.clearSession === "function") bridge.clearSession();
        lastToken = "";
        lastRoom = "";
        return;
      }
      var room = null;
      try {
        room = window.__asateerBilliardsRoom ||
          (typeof window.__room === "function" ? window.__room() : null);
      } catch (_) {}
      var ownRoom = room && room.status === "WAITING" && room.id ? String(room.id) : "";
      var now = Date.now();
      if (force || token !== lastToken || ownRoom !== lastRoom || now - lastSent > 30000) {
        bridge.updateSession(token, ownRoom);
        lastToken = token;
        lastRoom = ownRoom;
        lastSent = now;
      }
    } catch (_) {}
  }

  function refreshWaiting() {
    try {
      var bridge = window.AndroidWaitingMonitor;
      if (bridge && typeof bridge.waitingChanged === "function") bridge.waitingChanged();
    } catch (_) {}
  }

  syncSession(true);
  window.addEventListener("platform:waiting", refreshWaiting);
  window.addEventListener("storage", function () { syncSession(true); });
  document.addEventListener("visibilitychange", function () { if (!document.hidden) syncSession(true); });
  window.addEventListener("online", function () { syncSession(true); });
  window.setInterval(function () { syncSession(false); }, 2000);
})();
