package com.asateer.poolassist;

import org.json.JSONArray;
import org.json.JSONObject;
import android.webkit.JavascriptInterface;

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

    @JavascriptInterface
    public String predict(String request) {
        if (!loaded) return "{\"error\":\"libpoolengine.so غير موجودة أو تعذر تحميلها\"}";
        try {
            JSONObject root = new JSONObject(request);
            JSONArray input = root.getJSONArray("balls");
            if (input.length() < 1 || input.length() > 16)
                return "{\"error\":\"عدد الكرات يجب أن يكون بين 1 و16\"}";
            double[] flat = new double[input.length() * 6];
            for (int i = 0; i < input.length(); i++) {
                JSONObject b = input.getJSONObject(i);
                int k = i * 6;
                flat[k] = b.getInt("id");
                flat[k + 1] = b.getDouble("x");
                flat[k + 2] = b.getDouble("y");
                flat[k + 3] = b.optDouble("vx", 0);
                flat[k + 4] = b.optDouble("vy", 0);
                flat[k + 5] = b.optBoolean("in", false) ? 1 : 0;
            }
            JSONObject shot = root.getJSONObject("shot");
            return predictNative(flat, shot.getDouble("dx"), shot.getDouble("dy"),
                    shot.getDouble("power"), shot.optDouble("spinX", 0), shot.optDouble("spinY", 0));
        } catch (Exception e) {
            return "{\"error\":\"invalid request: " + e.getMessage().replace("\\", "\\\\").replace("\"", "\\\"") + "\"}";
        }
    }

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

    @JavascriptInterface public boolean isAvailable() { return loaded; }
}
