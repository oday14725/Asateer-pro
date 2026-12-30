Asateer Pro V49 — Local Billiards Overlay Loader
=================================================

1) Version 49 changes
---------------------
- LoaderActivity is the launcher for package com.asateer.poolassist.local.
- The standalone billiards helper launches above the original game package com.alasatergames.app.
- PoolOverlayService captures the screen locally using MediaProjection and ImageReader.
- PoolScreenVision detects ball centres and the cue shaft from local image pixels.
- PoolCalibration maps the four manually selected cloth corners to the 1000x500 Pool Engine coordinates.
- NativePoolEngine.predictLocal calls the existing C++ libpoolengine.so directly from Android. The billiards helper has no WebView bridge, injected scripts, or network request for positions.
- PoolOverlayView draws paths in each ball's own colour and draws resting circles only for balls that move. Solid-ball markers are filled; stripe-ball markers are hollow.
- Preview power defaults to 100% before a visible cue pull is detected, then the visible cue-to-ball gap is used to estimate pull strength.

2) How to use
-------------
1. Install the original Alasater APK (package com.alasatergames.app) and the V49 helper APK.
2. Open Asateer Local Loader and tap "تشغيل مساعد البلياردو فوق التطبيق الرسمي".
3. Approve Android's display-over-other-apps permission and screen-capture prompt.
4. After the billiards table appears, tap the cloth corners in this order: top-left, top-right, bottom-right, bottom-left.
5. The floating 🎱 button can restart calibration with a tap, or stop the service with a long press.
6. If the device rotates or the display size changes, recalibrate the table.

3) Chess
--------
The Stockfish engine, UCI adapter, automatic move UI, Stockfish Java manager, and Stockfish JNI packaging requirement have been removed from this build.
The ordinary Alasater platform remains accessible through the loader's platform button, so a player can still open and play the website's regular chess game manually. This APK does not provide chess analysis or automatic chess moves.

4) Local processing and accuracy limitations
---------------------------------------------
The current detector is a lightweight offline colour-segmentation and connected-component detector, not a trained neural network. It has not been validated against real match frames on the target device, so screen-derived positions must not be described as equivalent to the game's internal physics state yet.

- Ball IDs rely on the reference palette and a heuristic for solid/stripe classification.
- Cue direction and pull rely on visible shaft pixels and local image contrast. Some cue skins, themes, animations or effects can prevent reliable detection.
- The detector does not recover hidden ball velocity or spin from a still image; the current frame-to-engine adapter sends zero initial velocity and zero spin.
- Glare, shadows, ball overlap, animation blur and screen capture scaling can affect centres and class labels.
- When the cue ball or cue direction is not confidently found, the overlay hides the prediction rather than drawing a fabricated route.
- The C++ physics engine was not rewritten. Its inputs are now image-derived estimates instead of exact internal game coordinates; parity with the old mod cannot be guaranteed without device-level validation.

5) Privacy
-----------
PoolOverlayService processes screen pixels, detected positions and engine predictions on the device. It does not send captured frames or billiards coordinates to a server. The original game itself still uses its normal network connection. Waiting-list notification code also retains its existing site connection.

6) Build
--------
GitHub Actions workflow: .github/workflows/local-overlay-v49.yml
- Runs local overlay source checks, C++ parity checks and waiting-notification checks.
- Builds the ARM64 libpoolengine.so with the Android NDK.
- Builds the installable debug APK without requiring Stockfish.
- Uploads app/build/outputs/apk/debug/app-debug.apk as artifact asateer-local-pool-overlay-v49-debug.

The debug APK is unsigned for Play distribution but can be installed directly after Android permits installation from the chosen source. The build job must complete successfully and publish the Actions artifact before the APK is considered delivered.
