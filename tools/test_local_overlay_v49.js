'use strict';
const fs=require('fs');
const path=require('path');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const exists=p=>fs.existsSync(path.join(root,p));
const ok=(value,message)=>{if(!value)throw new Error('FAIL: '+message);console.log('PASS: '+message);};

const manifest=read('app/src/main/AndroidManifest.xml');
const main=read('app/src/main/java/com/asateer/poolassist/MainActivity.java');
const loader=read('app/src/main/java/com/asateer/poolassist/LoaderActivity.java');
const service=read('app/src/main/java/com/asateer/poolassist/PoolOverlayService.java');
const vision=read('app/src/main/java/com/asateer/poolassist/PoolScreenVision.java');
const calibration=read('app/src/main/java/com/asateer/poolassist/PoolCalibration.java');
const overlay=read('app/src/main/java/com/asateer/poolassist/PoolOverlayView.java');
const native=read('app/src/main/java/com/asateer/poolassist/NativePoolEngine.java');
const build=read('build-termux.sh');
const gradle=read('app/build.gradle.kts');

ok(!main.includes('injectLiveBilliardsBridge')&&!main.includes('AndroidPoolEngine'),
   'MainActivity no longer injects billiards guidance into the game website');
ok(!exists('app/src/main/assets/live_billiards_assist.js')&&!exists('app/src/main/assets/live_billiards_assist_bridge.js'),
   'retired injected billiards JavaScript is not packaged');
ok(manifest.includes('FOREGROUND_SERVICE_MEDIA_PROJECTION')&&manifest.includes('SYSTEM_ALERT_WINDOW'),
   'Android declares MediaProjection foreground-service and overlay permissions');
ok(manifest.includes('foregroundServiceType="mediaProjection"')&&manifest.includes('PoolOverlayService'),
   'local screen-capture service is declared as a mediaProjection service');
ok(manifest.includes('com.alasatergames.app')&&manifest.includes('LoaderActivity'),
   'standalone loader targets the original Alasater application');
ok(loader.includes('createScreenCaptureIntent()')&&loader.includes('Settings.canDrawOverlays'),
   'loader obtains explicit Android screen-capture and overlay consent');
ok(loader.includes('com.alasatergames.app')&&loader.includes('PoolOverlayService.EXTRA_RESULT_DATA'),
   'loader starts the overlay and opens the original game');
ok(service.includes('MediaProjection')&&service.includes('ImageReader')&&service.includes('PoolScreenVision'),
   'billiards ball positions are detected from local screen frames');
ok(service.includes('NativePoolEngine.predictLocal')&&!/OkHttp|HttpURLConnection|WebSocket|https?:\/\//.test(service),
   'screen frames and Pool Engine predictions remain on-device');
ok(vision.includes('collectComponents')&&vision.includes('PALETTE')&&vision.includes('detectCueAxis'),
   'local vision detects the numbered-ball palette and visible cue direction');
ok(calibration.includes('solve(p)')&&calibration.includes('invert(h)')&&calibration.includes('long side runs vertically'),
   'four-corner projective calibration supports portrait and landscape tables');
ok(overlay.includes('id>8')&&overlay.includes('colorFor(id)')&&overlay.includes('drawPath'),
   'predicted paths use ball colours; stripes are hollow and solids filled');
ok(native.includes('System.loadLibrary("poolengine")')&&native.includes('predictLocal')&&!native.includes('JavascriptInterface'),
   'Pool Engine JNI is called directly without a JavaScript bridge');
ok(main.includes('https://alasatergames.com/platform/?src=app')&&main.includes('injectWaitingMonitorBridge(view)'),
   'ordinary platform play and the existing waiting-notification bridge remain available');
ok(!main.includes('StockfishManager')&&!main.includes('AndroidStockfish')&&!main.includes('StockfishJavascriptBridge'),
   'all Stockfish runtime integration is removed from MainActivity');
ok(!exists('app/src/main/java/com/asateer/poolassist/StockfishManager.java')&&
   !exists('app/src/main/assets/stockfish_ui.js')&&
   !exists('app/src/main/jniLibs/arm64-v8a/libstockfish.so'),
   'Stockfish manager, user interface and engine binary are absent');
ok(!exists('app/src/main/assets/chess_move_adapter.js'),
   'automatic chess-move adapter is removed with Stockfish; manual website chess remains');
ok(/versionCode\s*=\s*49/.test(gradle),'Android app version is V49');
ok(build.includes('test_local_overlay_v49.js')&&!/stockfish|Stockfish|chess_move_adapter/i.test(build),
   'Termux build is independent of every Stockfish file');
console.log('NOTE: source contracts do not replace Android compilation or real-device vision testing.');
