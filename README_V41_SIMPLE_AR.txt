V41 — تبسيط بناء Termux

للبناء: استخدم TERMUX_BUILD_V41_SIMPLE_AR.txt.

تم إزالة اعتماد Gradle على CMake/NDK SDK. يُبنى محرك poolengine مباشرة بأداة clang++ من Termux، ثم يتم تجميع APK بالطريقة المعتادة. راجع نتائج build-termux.sh للتأكد من تضمين libpoolengine.so وlibc++_shared.so وlibstockfish.so في APK.
