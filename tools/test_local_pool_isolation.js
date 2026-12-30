'use strict';
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const exists = p => fs.existsSync(path.join(root, p));

const main = read('app/src/main/java/com/asateer/poolassist/MainActivity.java');
const manifest = read('app/src/main/AndroidManifest.xml');
const poolBridge = read('app/src/main/java/com/asateer/poolassist/NativePoolEngine.java');
const nativeBridge = read('app/src/main/cpp/native_bridge.cpp');
const nativeEngine = read('app/src/main/cpp/pool_engine.cpp');
const gradle = read('app/build.gradle.kts');
const build = read('build-termux.sh');
const stockfishUi = read('app/src/main/assets/stockfish_ui.js');
const waitingJs = read('app/src/main/assets/waiting_monitor_bridge.js');
const legacy = read('tools/reference/legacy_game_pool_assist_v44.html');

// The application must load the live site directly. No local HTML replacement is allowed.
if (!main.includes('https://alasatergames.com/platform/?src=app') || !main.includes('webView.loadUrl(START_URL)'))
  throw new Error('MainActivity is not opening the live Alasater platform URL');
if (/shouldInterceptRequest|shouldServeLocalGame|ASSET_HTML|game_pool_assist_pro\.html|errorResponse\(/.test(main))
  throw new Error('MainActivity still contains local main-document replacement logic');
if (!main.includes('new NativePoolEngine(), "AndroidPoolEngine"') ||
    !main.includes('new StockfishJavascriptBridge(), "AndroidStockfish"') ||
    !main.includes('new WaitingMonitorJavascriptBridge(), "AndroidWaitingMonitor"'))
  throw new Error('one or more native JavaScript bridges are missing');
if (!main.includes('injectChessMoveAdapter(view)') || !main.includes('injectStockfishUi(view)') ||
    !main.includes('injectWaitingMonitorBridge(view)') || !main.includes('injectLiveBilliardsBridge(view)'))
  throw new Error('one or more live-site game/service bridges are not injected after loading the live site');
if (exists('app/src/main/assets/game_pool_assist_pro.html'))
  throw new Error('legacy HTML unexpectedly remains in Android assets');
if (!build.includes('stockfish_ui.js') || !build.includes('waiting_monitor_bridge.js') ||
    build.includes('for asset in game_pool_assist_pro.html'))
  throw new Error('build script asset validation does not match the live-site architecture');
if (!build.includes("assets/game_pool_assist_pro.html"))
  throw new Error('APK validation does not guard against packaging the old HTML');

// The legacy fixture documents/tests the old integration, but is deliberately not loaded by MainActivity.
const fnStart = legacy.indexOf('function __poolAssistPredict(cue, dir) {');
const fnEnd = legacy.indexOf('\nfunction __poolAssistSetEightWarning', fnStart);
if (fnStart < 0 || fnEnd < 0) throw new Error('legacy billiards prediction reference function not found');
const predictFn = legacy.slice(fnStart, fnEnd);
if (!predictFn.includes('AndroidPoolEngine.predict') || !predictFn.includes('state.balls.map'))
  throw new Error('legacy billiards integration no longer documents its JNI data contract');
if (/fetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|\.open\s*\(/.test(predictFn))
  throw new Error('network API found in the legacy native prediction function');
if (!legacy.includes('function __poolAssistDraw(pred)') || !legacy.includes('path.points.forEach'))
  throw new Error('legacy Canvas trajectory implementation is missing from the reference fixture');

// Native billiards engine remains a local JNI/C++ component, independent of HTTP.
if (!poolBridge.includes('System.loadLibrary("poolengine")') || !poolBridge.includes('predictNative('))
  throw new Error('native billiards JNI loader or predictor is missing');
if (/OkHttp|HttpURLConnection|fetch\s*\(|WebSocket|URL\s*\(/.test(poolBridge))
  throw new Error('network API unexpectedly present in the native prediction bridge');
if (!nativeBridge.includes('asateer::predict') || !nativeBridge.includes('asateer::toJson'))
  throw new Error('JNI bridge does not call the local C++ predictor');
if (!nativeEngine.includes('predict(') || !nativeEngine.includes('paths'))
  throw new Error('local C++ prediction output is missing');

// Stockfish remains a separately injected module that uses the site's chess contract.
if (!stockfishUi.includes('window.__trix') || !stockfishUi.includes('playChessUci') ||
    !stockfishUi.includes('window.AndroidStockfish.analyze'))
  throw new Error('Stockfish injection no longer contains the expected chess bridge contract');
if (!main.includes('new StockfishManager(this'))
  throw new Error('StockfishManager is not initialized');

// Public waiting-table notifications remain independent of the legacy HTML document.
const monitor = read('app/src/main/java/com/asateer/poolassist/WaitingTableMonitorService.java');
if (!exists('app/src/main/java/com/asateer/poolassist/WaitingTableMonitorService.java') ||
    !exists('app/src/main/assets/waiting_monitor_bridge.js'))
  throw new Error('public background waiting monitor files are missing');
if (!waitingJs.includes('bridge.updateSession(token, ownRoom)') || !waitingJs.includes('bridge.waitingChanged()'))
  throw new Error('waiting monitor does not receive session and waiting events');
if (!monitor.includes('/api/platform/waiting') || !monitor.includes('Authorization') ||
    !monitor.includes('waiting_table_alerts') || !monitor.includes('count > oldCount'))
  throw new Error('background monitor does not track public table joins');
if (/BuddyPresenceManager|configureBuddy|Firebase|firebase|securetoken|identitytoolkit/i.test(monitor + waitingJs + main))
  throw new Error('Firebase friend-pairing code remains in the native app');
if (!manifest.includes('android.permission.INTERNET') ||
    !manifest.includes('android.permission.POST_NOTIFICATIONS') ||
    !manifest.includes('android.permission.FOREGROUND_SERVICE_DATA_SYNC') ||
    !manifest.includes('WaitingTableMonitorService'))
  throw new Error('required background notification permissions/service are missing');
if (!/okhttp/i.test(gradle) || /firebase/i.test(gradle))
  throw new Error('OkHttp poll dependency is missing or Firebase SDK was reintroduced');
if (!/versionCode\s*=\s*47/.test(gradle))
  throw new Error('versionCode was not advanced to 47');

console.log('PASS: live website loads directly; legacy HTML is not packaged; native JNI/Stockfish bridges, live pool iframe assistant, chess adapter, and public waiting notifications remain present.');
