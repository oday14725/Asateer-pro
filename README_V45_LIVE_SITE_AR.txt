Asateer Vision V45 — فتح الموقع المباشر مع إبقاء الجسور الأصلية
===========================================================

الهدف
-----
يفتح التطبيق الصفحة الحقيقية من:
https://alasatergames.com/platform/?src=app
ولا يستبدلها بملف HTML محلي قديم.

ما تغيّر عن V44
---------------
- إزالة اعتراض طلب الصفحة الرئيسية من WebView.
- حذف ASSET_HTML وshouldServeLocalGame وerrorResponse من MainActivity.
- نقل game_pool_assist_pro.html من مجلد Android assets إلى tools/reference/legacy_game_pool_assist_v44.html ليبقى مرجعاً لاختبارات الإصدارات السابقة فقط. لا يقرأه التطبيق ولا يُضمّن داخل APK.
- الإبقاء على WebView حتى تستمر جسور Java/JNI المحلية في العمل؛ فتح Chrome/TWA مباشرة لن يتيح هذه الجسور.
- الإبقاء على AndroidPoolEngine وlibpoolengine.so ومحرك C++ المحلي.
- الإبقاء على StockfishManager وAndroidStockfish وحقن stockfish_ui.js.
- الإبقاء على AndroidWaitingMonitor وخدمة WaitingTableMonitorService وإشعارات طاولات الانتظار العامة.
- الإبقاء على تحميل موارد الموقع وواجهات API وWebSocket المباراة من النطاق الحقيقي دون اعتراض الصفحة الرئيسية.
- تحديث versionCode إلى 45.

توافق الواجهة الأمامية — نقطة يجب الانتباه إليها
-----------------------------------------------
وجود ملف libpoolengine.so وجسر AndroidPoolEngine داخل التطبيق لا يكفي وحده لإظهار مساعد البلياردو. في V44 كان استدعاء AndroidPoolEngine.predict ورسم المسارات ولوحة المساعد جزءاً من JavaScript داخل HTML المحلي القديم. في V45 هذا الملف لا يُحمّل، ولذلك يحتاج موقع alasatergames.com الحي إلى تنفيذ/استدعاء واجهة JavaScript المتوافقة مع AndroidPoolEngine كي تظهر توقعات البلياردو مجدداً.

الأمر نفسه ينطبق على تعديلات الواجهة والبوتات الأخرى التي كانت مدمجة في كتلة JavaScript داخل HTML القديم، مثل بوتات تركس/الطاولة وبعض وظائف عرض اللعبة. هذه الشيفرات محفوظة في ملف المرجع لاختبارات المطور فقط، لكنها لا تعمل من تلقاء نفسها بعد الانتقال إلى الموقع الحي. يلزم نقلها إلى ملفات JavaScript حديثة متوافقة مع بنية الموقع الحالية أو تعديل مصدر الموقع نفسه.

محرك الشطرنج منفصل أكثر: يحقن التطبيق stockfish_ui.js بعد تحميل الصفحة. يعتمد هذا الملف على واجهة الموقع window.__trix مع __trix.chess وplayChessUci وعنصر .ch-stage. عمله على الموقع الحالي مشروط ببقاء هذه الواجهات كما هي؛ لم يكن ممكناً التحقق من الشيفرة الحية للموقع من بيئة إعداد هذا الأرشيف.

جسر الإشعارات ينتظر مفاتيح/أحداث الموقع التالية: localStorage.poker_token وwindow.__room وحدث platform:waiting، كما يستخدم فتح الطاولة window.__wtOpen. خدمة Android تقرأ GET /api/platform/waiting باستخدام Bearer token. إذا تغيّرت هذه الواجهات على الموقع الحي، فيلزم مواءمة waiting_monitor_bridge.js.

بالتالي: هذا الإصدار يحقق فتح الموقع الحقيقي وإبقاء مكونات المحركات والجسور والخدمة داخل التطبيق، لكنه لا يدّعي أن كل وظائف واجهة المود القديمة ستظهر تلقائياً على الموقع المباشر من دون نقل تكامل JavaScript إلى كود الموقع الحالي.

البناء في Termux
----------------
يتطلب ARM64 وJava 21 وGradle وNode.js وclang وAndroid SDK Platform 34 وBuild Tools 35.0.0.

cd ~/asateer_v45/poolassist_android_fixed_termux_v9
mkdir -p app/src/main/jniLibs/arm64-v8a
cp ~/storage/shared/Download/alasateer/libstockfish.so app/src/main/jniLibs/arm64-v8a/libstockfish.so
bash build-termux.sh
cp app/build/outputs/apk/debug/app-debug.apk ~/storage/shared/Download/alasateer/Asateer-Vision-V45.apk

يقوم build-termux.sh بتشغيل اختبارات محرك C++ والجسور والإشعارات، ثم يفحص APK للتأكد من:
- وجود libpoolengine.so وlibc++_shared.so وlibstockfish.so.
- عدم وجود assets/game_pool_assist_pro.html داخل APK.

ملاحظة البناء
-------------
لم يتم بناء APK في بيئة إعداد الأرشيف لأن بيئة Android SDK/Termux المستهدفة ومكتبة libstockfish.so الأصلية ARM64 غير متاحتين هنا. تم تشغيل اختبارات Node.js الساكنة والمحلية المتاحة داخل الأرشيف.
