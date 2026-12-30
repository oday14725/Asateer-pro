#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

# استخدم JDK الموجود في Termux، ولا تستدعِ CMake أو NDK الخاصين بـ Android SDK.
if [ -z "${JAVA_HOME:-}" ] && [ -d "${PREFIX:-/data/data/com.termux/files/usr}/lib/jvm/java-21-openjdk" ]; then
  export JAVA_HOME="${PREFIX:-/data/data/com.termux/files/usr}/lib/jvm/java-21-openjdk"
fi
if [ -n "${JAVA_HOME:-}" ]; then
  export PATH="$JAVA_HOME/bin:$PATH"
fi

CXX="${CXX:-clang++}"
if ! command -v "$CXX" >/dev/null 2>&1; then
  echo "clang++ غير مثبت. نفّذ: pkg install clang" >&2
  exit 1
fi
if ! command -v gradle >/dev/null 2>&1; then
  echo "Gradle غير مثبت. نفّذ: pkg install gradle" >&2
  exit 1
fi
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js غير مثبت. نفّذ: pkg install nodejs-lts" >&2
  exit 1
fi

ENGINE="$ROOT/app/src/main/jniLibs/arm64-v8a/libstockfish.so"
if [ ! -s "$ENGINE" ]; then
  echo "لم أجد محرك Stockfish المطلوب: $ENGINE" >&2
  echo "انسخه قبل البناء إلى app/src/main/jniLibs/arm64-v8a/libstockfish.so" >&2
  exit 1
fi
if [ "$(stat -c%s "$ENGINE")" -lt 20000000 ]; then
  echo "حجم libstockfish.so أصغر من المتوقع؛ لن أستبدل الملف أو أعدّله." >&2
  exit 1
fi

for asset in stockfish_ui.js waiting_monitor_bridge.js chess_move_adapter.js live_billiards_assist.js live_billiards_assist_bridge.js; do
  if [ ! -s "$ROOT/app/src/main/assets/$asset" ]; then
    echo "ملف التطبيق مفقود: app/src/main/assets/$asset" >&2
    exit 1
  fi
done

# فحص صياغة ملفات الربط قبل اختبارات المشروع.
for js in stockfish_ui.js waiting_monitor_bridge.js chess_move_adapter.js live_billiards_assist.js live_billiards_assist_bridge.js; do
  node --check "$ROOT/app/src/main/assets/$js"
done

# اختبارات المحرك المحلي، تحميل الموقع المباشر، وجسور الألعاب والخدمات.
echo "تشغيل اختبارات المحرك والجسور وتحميل الموقع المباشر..."
node "$ROOT/tools/test_live_site_bridges_v46.js"
node "$ROOT/tools/test_chess_move_adapter_v46.js"
node "$ROOT/tools/test_native_parity.js"
node "$ROOT/tools/test_local_pool_isolation.js"
node "$ROOT/tools/test_waiting_monitor_v31.js"

# بناء JNI مباشرة بواسطة clang++ الخاص بـ Termux.
# هذا المترجم يستهدف Android/Bionic مباشرة، ولا يحتاج CMake SDK أو NDK SDK.
if [ "$(uname -m)" != "aarch64" ]; then
  echo "هذا الإصدار يحتاج Termux على جهاز ARM64 (aarch64)." >&2
  echo "المعمارية الحالية: $(uname -m)" >&2
  exit 1
fi

if [ -z "${JAVA_HOME:-}" ] || [ ! -f "$JAVA_HOME/include/jni.h" ]; then
  echo "لم أجد JNI headers داخل JAVA_HOME." >&2
  echo "تأكد من تثبيت Java 21: pkg install openjdk-21" >&2
  exit 1
fi
JNI_INCLUDE="$JAVA_HOME/include"
JNI_PLATFORM="$JNI_INCLUDE/linux"
if [ ! -f "$JNI_PLATFORM/jni_md.h" ]; then
  echo "ملف jni_md.h غير موجود في: $JNI_PLATFORM" >&2
  exit 1
fi

PREFIX_DIR="${PREFIX:-/data/data/com.termux/files/usr}"
CXX_RUNTIME="$PREFIX_DIR/lib/libc++_shared.so"
if [ ! -s "$CXX_RUNTIME" ]; then
  echo "لم أجد libc++_shared.so الخاصة بمترجم Termux في $CXX_RUNTIME" >&2
  echo "أعد تثبيت clang: pkg install clang" >&2
  exit 1
fi

LIBDIR="$ROOT/app/src/main/jniLibs/arm64-v8a"
mkdir -p "$LIBDIR"
echo "بناء libpoolengine.so مباشرة لـ Android arm64-v8a..."
"$CXX" \
  --target=aarch64-linux-android23 \
  -std=c++17 -O3 -fno-fast-math -ffp-contract=off \
  -fPIC -shared -Wall -Wextra \
  -I"$JNI_INCLUDE" -I"$JNI_PLATFORM" \
  "$ROOT/app/src/main/cpp/pool_engine.cpp" \
  "$ROOT/app/src/main/cpp/native_bridge.cpp" \
  -o "$LIBDIR/libpoolengine.so"

# مكتبة C++ القياسية مطلوبة وقت تحميل JNI، لذلك نضمّنها بجانب المحرك.
cp -f "$CXX_RUNTIME" "$LIBDIR/libc++_shared.so"

# تأكيد أن SDK يحتوي فقط على متطلبات بناء Android العادية.
SDK_DIR="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-$HOME/lib/android-sdk-9123335}}"
if [ ! -f "$SDK_DIR/platforms/android-34/android.jar" ]; then
  echo "لم أجد android-34 داخل: $SDK_DIR" >&2
  echo "ثبّت Android Platform 34 بواسطة sdkmanager." >&2
  exit 1
fi
if [ ! -d "$SDK_DIR/build-tools/35.0.0" ]; then
  echo "لم أجد Build Tools 35.0.0 داخل: $SDK_DIR" >&2
  echo "ثبّتها بواسطة sdkmanager." >&2
  exit 1
fi
printf 'sdk.dir=%s\n' "$SDK_DIR" > local.properties

printf '\nJava: '
java -version 2>&1 | sed -n '1p'
printf 'Compiler: '
"$CXX" --version | sed -n '1p'
printf 'SDK: %s\n' "$SDK_DIR"

gradle --no-daemon :app:assembleDebug

APK="$ROOT/app/build/outputs/apk/debug/app-debug.apk"
if [ ! -s "$APK" ]; then
  echo "لم يتم إنشاء APK في المسار المتوقع." >&2
  exit 1
fi
APK_LIST="$(mktemp)"
trap 'rm -f "$APK_LIST"' EXIT
unzip -l "$APK" > "$APK_LIST"
for lib in lib/arm64-v8a/libpoolengine.so lib/arm64-v8a/libc++_shared.so lib/arm64-v8a/libstockfish.so; do
  if ! grep -Fq "$lib" "$APK_LIST"; then
    echo "خطأ: الملف $lib غير موجود داخل APK." >&2
    exit 1
  fi
done
if grep -Fq 'assets/game_pool_assist_pro.html' "$APK_LIST"; then
  echo "خطأ: ملف HTML المحلي القديم ما زال مضمّناً داخل APK." >&2
  exit 1
fi
printf '\nنجح البناء: محركات البلياردو وC++ وStockfish مضمّنة، والصفحة الرئيسية تُحمّل من الموقع مباشرة دون HTML محلي.\n%s\n' "$APK"
