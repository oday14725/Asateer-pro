package com.asateer.poolassist;

/** JNI bridge to libpoolengine.so. No network APIs are used here. */
public final class NativePoolEngine {
    private static volatile boolean loaded;
    static {
        try { System.loadLibrary("poolengine"); loaded = true; }
        catch (UnsatisfiedLinkError e) { loaded = false; }
    }
    public NativePoolEngine() {}
    private static native String predictNative(double[] balls, double dx, double dy,
                                                double power, double spinX, double spinY);

    /** Direct in-process API used by the independent screen-overlay service. */
    public static String predictLocal(double[] balls, double dx, double dy,
                                      double power, double spinX, double spinY) {
        if (!loaded) return "{\"error\":\"libpoolengine.so غير موجودة أو تعذر تحميلها\"}";
        if (balls == null || balls.length < 6 || balls.length % 6 != 0 || balls.length > 96)
            return "{\"error\":\"invalid local ball array\"}";
        for (double value : balls) if (!Double.isFinite(value))
            return "{\"error\":\"non-finite ball coordinate\"}";
        return predictNative(balls, dx, dy, power, spinX, spinY);
    }

    public static boolean isAvailableLocal() { return loaded; }
}
