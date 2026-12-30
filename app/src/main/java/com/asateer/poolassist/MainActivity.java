package com.asateer.poolassist;

import android.app.Activity;
import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import org.json.JSONObject;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.JavascriptInterface;
import android.widget.Toast;
import android.widget.FrameLayout;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

/**
 * Loads the live Alasater platform directly in WebView.
 * Native engine and waiting-notification bridges remain attached to the trusted
 * first-party page; ordinary site assets, APIs, and game WebSockets load normally.
 */
public final class MainActivity extends Activity {
    private static final String TAG = "PoolAssistPRO";
    private static final String START_URL = "https://alasatergames.com/platform/?src=app";
    private static final String LEGACY_MONITOR_PREFS = "asateer_waiting_monitor";
    private static final int REQUEST_POST_NOTIFICATIONS = 718;
    private boolean notificationPermissionRequestPending;
    private boolean notificationPermissionRequestAttempted;
    private String pendingWaitingTableId = "";
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private WebView webView;
    private StockfishManager stockfishManager;
    private volatile boolean trustedPage;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        removeLegacyBuddyDataOnly();
        consumeWaitingTableIntent(getIntent());
        // Keep the display awake while Asateer Pro is visible and in use.
        // Android automatically stops honoring this when the activity is no longer visible.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setStatusBarColor(Color.rgb(14, 22, 33));
        getWindow().setNavigationBarColor(Color.rgb(8, 13, 19));
        stockfishManager = new StockfishManager(this, javascript -> runOnUiThread(() -> {
            if (webView != null && trustedPage) {
                webView.evaluateJavascript(javascript, null);
            }
        }));
        createWebView();

        boolean restored = savedInstanceState != null
                && webView.restoreState(savedInstanceState) != null;
        if (!restored) {
            webView.loadUrl(START_URL);
        } else if (!pendingWaitingTableId.isEmpty()) {
            mainHandler.postDelayed(() -> tryOpenPendingWaitingTable(0), 900);
        }
    }


    /** Remove only obsolete friend-link data; preserve public waiting-list state and alerts. */
    private void removeLegacyBuddyDataOnly() {
        try {
            SharedPreferences legacy = getSharedPreferences(LEGACY_MONITOR_PREFS, MODE_PRIVATE);
            SharedPreferences.Editor edit = legacy.edit();
            for (String key : legacy.getAll().keySet()) {
                if (key.startsWith("buddy_")) edit.remove(key);
            }
            edit.apply();
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.cancel(24001);
                if (Build.VERSION.SDK_INT >= 26) {
                    manager.deleteNotificationChannel("friend_presence_alerts");
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "Could not clear obsolete friend-link data", e);
        }
    }

    @SuppressWarnings("SetJavaScriptEnabled")
    private void createWebView() {
        webView = new WebView(this);
        webView.setBackgroundColor(Color.rgb(14, 22, 33));
        webView.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setLoadsImagesAutomatically(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setSupportMultipleWindows(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        webView.addJavascriptInterface(new NativePoolEngine(), "AndroidPoolEngine");
        webView.addJavascriptInterface(new StockfishJavascriptBridge(), "AndroidStockfish");
        webView.addJavascriptInterface(new WaitingMonitorJavascriptBridge(), "AndroidWaitingMonitor");

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(webView, true);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                trustedPage = isFirstParty(Uri.parse(url));
                super.onPageStarted(view, url, favicon);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                trustedPage = isFirstParty(Uri.parse(url));
                if (trustedPage) {
                    injectChessMoveAdapter(view);
                    injectStockfishUi(view);
                    injectWaitingMonitorBridge(view);
                    injectLiveBilliardsBridge(view);
                    tryOpenPendingWaitingTable(0);
                }
            }

            // Do not intercept the platform document. The live HTTPS website is the
            // source of truth, matching the original Alasater app's launch URL.
            // Native engines and notification bridges remain attached to this WebView.

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (isFirstParty(uri)) {
                    return false;
                }
                return openExternal(uri);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request,
                                       WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (request.isForMainFrame()) {
                    Log.e(TAG, "Main page load failed: " + error.getDescription());
                    Toast.makeText(MainActivity.this,
                            "تعذّر الاتصال بالأساطير. تحقق من الإنترنت ثم أعد التحميل.",
                            Toast.LENGTH_LONG).show();
                }
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                trustedPage = false;
                Log.e(TAG, "WebView renderer exited; recreating the page");
                try {
                    ViewGroup parent = (ViewGroup) view.getParent();
                    if (parent != null) parent.removeView(view);
                    view.destroy();
                } catch (Exception ignored) {
                }
                createWebView();
                webView.loadUrl(START_URL);
                return true;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(android.webkit.ConsoleMessage message) {
                if (message.messageLevel() == android.webkit.ConsoleMessage.MessageLevel.ERROR) {
                    Log.e(TAG, message.message() + " (" + message.sourceId() + ":" + message.lineNumber() + ")");
                }
                return super.onConsoleMessage(message);
            }
        });

        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition,
                                        String mimetype, long contentLength) {
                openExternal(Uri.parse(url));
            }
        });

        FrameLayout root = new FrameLayout(this);
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        if ((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }
    }

    private String readAssetText(String name) throws IOException {
        try (InputStream input = getAssets().open(name);
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            int count;
            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
            return output.toString(StandardCharsets.UTF_8.name());
        }
    }

    private void injectChessMoveAdapter(WebView view) {
        try {
            view.evaluateJavascript(readAssetText("chess_move_adapter.js"), null);
        } catch (IOException e) {
            Log.e(TAG, "Could not inject live chess UCI adapter", e);
        }
    }

    private void injectStockfishUi(WebView view) {
        try {
            view.evaluateJavascript(readAssetText("stockfish_ui.js"), null);
        } catch (IOException e) {
            Log.e(TAG, "Could not inject Stockfish controls", e);
        }
    }

    private void injectLiveBilliardsBridge(WebView view) {
        try {
            String assistant = readAssetText("live_billiards_assist.js");
            String bridge = readAssetText("live_billiards_assist_bridge.js");
            String script = "window.__asateerPoolAssistSource=" + JSONObject.quote(assistant) + ";\n" + bridge;
            view.evaluateJavascript(script, null);
        } catch (IOException e) {
            Log.e(TAG, "Could not inject live billiards assistant bridge", e);
        }
    }

    private boolean isTrustedPage() {
        return trustedPage && webView != null;
    }

    private final class StockfishJavascriptBridge {
        @JavascriptInterface
        public boolean isAvailable() {
            return isTrustedPage() && stockfishManager != null && stockfishManager.isAvailable();
        }

        @JavascriptInterface
        public long analyze(String fen, int depth) {
            if (!isTrustedPage() || stockfishManager == null) return -1;
            return stockfishManager.analyze(fen, depth);
        }

        @JavascriptInterface
        public void stop() {
            if (isTrustedPage() && stockfishManager != null) stockfishManager.stopSearch();
        }
    }

    private void injectWaitingMonitorBridge(WebView view) {
        try {
            view.evaluateJavascript(readAssetText("waiting_monitor_bridge.js"), null);
        } catch (IOException e) {
            Log.e(TAG, "Could not inject waiting monitor bridge", e);
        }
    }

    private final class WaitingMonitorJavascriptBridge {
        @JavascriptInterface
        public void updateSession(String token, String ownRoomId) {
            if (!isTrustedPage() || token == null || token.trim().length() < 20) return;
            WaitingTableMonitorService.saveSession(MainActivity.this, token, ownRoomId);
            runOnUiThread(() -> ensureWaitingNotificationPermission());
        }

        @JavascriptInterface
        public void clearSession() {
            if (!isTrustedPage()) return;
            WaitingTableMonitorService.clearSession(MainActivity.this);
        }

        @JavascriptInterface
        public void waitingChanged() {
            if (!isTrustedPage()) return;
            WaitingTableMonitorService.requestImmediateCheck(MainActivity.this);
        }
    }

    private void ensureWaitingNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            if (!notificationPermissionRequestPending && !notificationPermissionRequestAttempted) {
                notificationPermissionRequestPending = true;
                notificationPermissionRequestAttempted = true;
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQUEST_POST_NOTIFICATIONS);
            }
            return;
        }
        WaitingTableMonitorService.startIfEnabled(this);
    }

    @Override
    protected void onResume() {
        super.onResume();
        WaitingTableMonitorService.startIfEnabled(this);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQUEST_POST_NOTIFICATIONS) {
            notificationPermissionRequestPending = false;
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                WaitingTableMonitorService.startIfEnabled(this);
                Toast.makeText(this, "تم تفعيل تنبيهات دخول اللاعبين إلى الطاولات", Toast.LENGTH_SHORT).show();
            } else {
                Toast.makeText(this, "فعّل إشعارات Asateer Pro حتى تصلك تنبيهات دخول اللاعبين", Toast.LENGTH_LONG).show();
            }
        }
    }

    private void consumeWaitingTableIntent(Intent intent) {
        if (intent == null) return;
        String id = intent.getStringExtra("waiting_table_id");
        if (id != null && !id.trim().isEmpty()) pendingWaitingTableId = id.trim();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        consumeWaitingTableIntent(intent);
        tryOpenPendingWaitingTable(0);
    }

    private void tryOpenPendingWaitingTable(int attempt) {
        if (pendingWaitingTableId.isEmpty() || webView == null || attempt > 20) return;
        String id = pendingWaitingTableId;
        String js = "(function(){if(typeof window.__wtOpen!=='function')return 'wait';window.__wtOpen(" + JSONObject.quote(id) + ");return 'opened'})()";
        webView.evaluateJavascript(js, result -> {
            if ("\"opened\"".equals(result)) {
                pendingWaitingTableId = "";
            } else {
                mainHandler.postDelayed(() -> tryOpenPendingWaitingTable(attempt + 1), 500);
            }
        });
    }

    private boolean isFirstParty(Uri uri) {
        String scheme = uri.getScheme();
        String host = uri.getHost();
        return "https".equalsIgnoreCase(scheme)
                && host != null
                && ("alasatergames.com".equalsIgnoreCase(host)
                    || "www.alasatergames.com".equalsIgnoreCase(host));
    }

    private boolean openExternal(Uri uri) {
        String scheme = uri.getScheme();
        if (scheme == null) return true;
        try {
            if ("https".equalsIgnoreCase(scheme) || "http".equalsIgnoreCase(scheme)
                    || "mailto".equalsIgnoreCase(scheme) || "tel".equalsIgnoreCase(scheme)) {
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } else if ("intent".equalsIgnoreCase(scheme)) {
                Intent intent = Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME);
                startActivity(intent);
            }
        } catch (ActivityNotFoundException | java.net.URISyntaxException e) {
            Log.w(TAG, "No external handler for " + uri, e);
            Toast.makeText(this, "لا يوجد تطبيق لفتح هذا الرابط", Toast.LENGTH_SHORT).show();
        }
        return true;
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        if (webView != null) webView.saveState(outState);
        super.onSaveInstanceState(outState);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        trustedPage = false;
        if (stockfishManager != null) {
            stockfishManager.close();
            stockfishManager = null;
        }
        if (webView != null) {
            try {
                webView.stopLoading();
                webView.setWebChromeClient(null);
                webView.setWebViewClient(null);
                ViewGroup parent = (ViewGroup) webView.getParent();
                if (parent != null) parent.removeView(webView);
                webView.destroy();
            } catch (Exception ignored) {
            }
            webView = null;
        }
        super.onDestroy();
    }
}
