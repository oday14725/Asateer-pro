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
const chess=read('app/src/main/assets/chess_move_adapter.js');
const stockfish=read('app/src/main/assets/stockfish_ui.js');
const build=read('build-termux.sh');
const gradle=read('app/build.gradle.kts');

ok(!main.includes('injectLiveBilliardsBridge')&&!main.includes('AndroidPoolEngine'),
   'MainActivity no longer injects or exposes the billiards engine to the website');
ok(!exists('app/src/main/assets/live_billiards_assist.js')&&!exists('app/src/main/assets/live_billiards_assist_bridge.js'),
   'retired injected billiards JavaScript is not packaged in app assets');
ok(manifest.includes('FOREGROUND_SERVICE_MEDIA_PROJECTION')&&manifest.includes('SYSTEM_ALERT_WINDOW'),
   'Android declares MediaProjection foreground-service and overlay permissions');
ok(manifest.includes('foregroundServiceType="mediaProjection"')&&manifest.includes('PoolOverlayService'),
   'standalone capture service is declared as a mediaProjection service');
ok(manifest.includes('com.alasatergames.app')&&manifest.includes('LoaderActivity'),
   'loader can discover and launch the original Alasater APK');
ok(loader.includes('createScreenCaptureIntent()')&&loader.includes('Settings.canDrawOverlays'),
   'loader obtains explicit Android screen-capture and overlay consent');
ok(loader.includes('com.alasatergames.app')&&loader.includes('PoolOverlayService.EXTRA_RESULT_DATA'),
   'loader starts the overlay on top of the original application');
ok(service.includes('MediaProjection')&&service.includes('ImageReader')&&service.includes('PoolScreenVision'),
   'billiards positions are sourced from local screen frames, not website state');
ok(service.includes('NativePoolEngine.predictLocal')&&!/OkHttp|HttpURLConnection|WebSocket|https?:\/\//.test(service),
   'captured frames and prediction requests stay on-device');
ok(vision.includes('collectComponents')&&vision.includes('PALETTE')&&vision.includes('detectCueAxis'),
   'local vision detects the numbered-ball palette and visible cue axis');
ok(calibration.includes('solve(p)')&&calibration.includes('invert(h)')&&calibration.includes('long side runs vertically'),
   'four-corner projective calibration supports landscape and portrait tables');
ok(overlay.includes('id>8')&&overlay.includes('colorFor(id)')&&overlay.includes('drawPath'),
   'each predicted path uses its ball colour; stripes are hollow and solids filled');
ok(native.includes('System.loadLibrary("poolengine")')&&native.includes('predictLocal')&&!native.includes('JavascriptInterface'),
   'C++ Pool Engine is called directly from Android without a JavaScript bridge');
ok(chess.includes('function playUci(uci)')&&chess.includes('api.botAction(action)')&&stockfish.includes('playChessUci'),
   'existing chess adapter and Stockfish UI files remain present');
ok(main.includes('injectChessMoveAdapter(view)')&&main.includes('injectStockfishUi(view)'),
   'existing chess integration remains enabled in its original WebView mode');
ok(/versionCode\s*=\s*48/.test(gradle),'app version is V48');
ok(build.includes('test_local_overlay_v48.js'),'Termux build runs the new local-overlay contract test');
console.log('NOTE: these are source-contract checks. Screen-detection accuracy still requires real device frames and calibration.');
