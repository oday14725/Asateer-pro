Asateer Vision V47 — إصلاح ربط Stockfish بالشطرنج

هذا الإصدار يحافظ على تكامل الموقع الحي V46 ويصلح طبقة إرسال نقلة الشطرنج. أُعيد استخدام صيغة الإجراء الأصلية للعبة بدلاً من الاعتماد على النقرات البرمجية، مع اختبار تنفيذي جديد يعمل ضمن build-termux.sh.

راجع UPDATE_V47_CHESS_MOVE_ADAPTER_FIX_AR.txt للتفاصيل. يلزم وضع libstockfish.so الأصلي ARM64 في app/src/main/jniLibs/arm64-v8a قبل البناء.
