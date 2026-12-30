package com.asateer.poolassist;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

import okhttp3.Call;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;

/**
 * Monitors the platform waiting list without opening a second platform
 * WebSocket/session. The WebView's existing platform socket requests an
 * immediate HTTP refresh when it receives platform_waiting_count; this service
 * also polls once per second while running in the background.
 */
public final class WaitingTableMonitorService extends Service {
    private static final String TAG = "AsateerWaitingMonitor";
    private static final String PREFS = "asateer_waiting_monitor";
    private static final String CHANNEL_STATUS = "waiting_monitor_status";
    private static final String CHANNEL_ALERTS = "waiting_table_alerts";
    private static final int STATUS_NOTIFICATION_ID = 18001;
    private static final String ACTION_START = "com.asateer.poolassist.waiting.START";
    private static final String ACTION_REFRESH = "com.asateer.poolassist.waiting.REFRESH";
    private static final String ACTION_STOP = "com.asateer.poolassist.waiting.STOP";
    private static final String EXTRA_TABLE_ID = "waiting_table_id";

    // Healthy background polling cadence. Failed requests use exponential backoff.
    private static final long FAST_POLL_MS = 1_000L;
    private static final long MAX_RETRY_POLL_MS = 30_000L;
    private static final String TABLE_STATE_KEY = "table_state_v31";

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final AtomicBoolean pollInFlight = new AtomicBoolean(false);
    private final Runnable pollRunnable = this::fetchWaitingList;

    private OkHttpClient http;
    private volatile Call activeCall;
    private volatile boolean stopping;
    private volatile boolean monitorActive;
    private volatile boolean immediatePollRequested;
    private volatile String token = "";
    private String ownWaitingRoomId = "";
    private int consecutiveFailures;

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static void saveSession(Context context, String token, String ownRoomId) {
        if (token == null || token.trim().length() < 20) return;
        prefs(context).edit()
                .putString("token", token.trim())
                .putString("own_room", ownRoomId == null ? "" : ownRoomId)
                .apply();
        startIfEnabled(context);
    }

    public static void clearSession(Context context) {
        prefs(context).edit()
                .remove("token")
                .remove("own_room")
                .remove("active_ids")
                .remove(TABLE_STATE_KEY)
                .apply();
        startIfEnabled(context);
    }

    public static void startIfEnabled(Context context) {
        SharedPreferences p = prefs(context);
        boolean waitingEnabled = p.getBoolean("enabled", true) && p.getString("token", "").length() >= 20;
        if (!waitingEnabled) {
            context.stopService(new Intent(context, WaitingTableMonitorService.class));
            return;
        }
        if (Build.VERSION.SDK_INT >= 33
                && context.checkSelfPermission("android.permission.POST_NOTIFICATIONS")
                != android.content.pm.PackageManager.PERMISSION_GRANTED) return;
        startServiceIntent(context, ACTION_START);
    }

    /** Called by the existing WebView socket event; it does not create another socket. */
    public static void requestImmediateCheck(Context context) {
        SharedPreferences p = prefs(context);
        if (!p.getBoolean("enabled", true) || p.getString("token", "").length() < 20) return;
        startServiceIntent(context, ACTION_REFRESH);
    }

    private static void startServiceIntent(Context context, String action) {
        Intent intent = new Intent(context, WaitingTableMonitorService.class).setAction(action);
        try {
            if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent);
            else context.startService(intent);
        } catch (Exception e) {
            Log.e(TAG, "Could not start waiting monitor", e);
        }
    }

    public static void setEnabled(Context context, boolean enabled) {
        prefs(context).edit().putBoolean("enabled", enabled).apply();
        if (enabled) startIfEnabled(context);
        else context.stopService(new Intent(context, WaitingTableMonitorService.class));
    }

    @Override public void onCreate() {
        super.onCreate();
        createChannels();
        http = new OkHttpClient.Builder()
                .connectTimeout(6, TimeUnit.SECONDS)
                .readTimeout(8, TimeUnit.SECONDS)
                .writeTimeout(6, TimeUnit.SECONDS)
                .retryOnConnectionFailure(true)
                .build();
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopMonitor();
            stopSelf();
            return START_NOT_STICKY;
        }

        SharedPreferences p = prefs(this);
        String nextToken = p.getString("token", "");
        ownWaitingRoomId = p.getString("own_room", "");
        boolean tokenChanged = !nextToken.equals(token);
        if (tokenChanged) {
            token = nextToken;
            Call oldCall = activeCall;
            if (oldCall != null) oldCall.cancel();
        }

        boolean waitingEnabled = p.getBoolean("enabled", true) && token.length() >= 20;
        if (!waitingEnabled) {
            stopMonitor();
            stopSelf();
            return START_NOT_STICKY;
        }

        stopping = false;
        startAsForeground();
        if (!monitorActive) {
            monitorActive = true;
            consecutiveFailures = 0;
            immediatePollRequested = false;
            handler.removeCallbacks(pollRunnable);
            if (waitingEnabled) handler.post(pollRunnable); // first check starts immediately
        } else if (intent != null && ACTION_REFRESH.equals(intent.getAction())) {
            requestImmediatePoll();
        } else if (tokenChanged && waitingEnabled) {
            requestImmediatePoll();
        }
        return START_STICKY;
    }

    private void startAsForeground() {
        Notification notification = notificationBuilder(CHANNEL_STATUS)
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle("Asateer Pro · مراقبة طاولات الانتظار")
                .setContentText("تنبيهات دخول اللاعبين إلى طاولات الانتظار")
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setCategory(Notification.CATEGORY_SERVICE)
                .setColor(Color.rgb(211, 166, 70))
                .setContentIntent(openAppPendingIntent(null))
                .build();
        if (Build.VERSION.SDK_INT >= 29) {
            startForeground(STATUS_NOTIFICATION_ID, notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        } else {
            startForeground(STATUS_NOTIFICATION_ID, notification);
        }
    }

    private PendingIntent openAppPendingIntent(String tableId) {
        Intent open = new Intent(this, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (tableId != null) open.putExtra(EXTRA_TABLE_ID, tableId);
        int requestCode = tableId == null ? 18002 : tableId.hashCode();
        return PendingIntent.getActivity(this, requestCode, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private void requestImmediatePoll() {
        if (stopping || !monitorActive) return;
        handler.removeCallbacks(pollRunnable);
        if (pollInFlight.get()) {
            immediatePollRequested = true;
        } else {
            handler.post(pollRunnable);
        }
    }

    private void fetchWaitingList() {
        if (stopping || !monitorActive || token.length() < 20) return;
        if (!pollInFlight.compareAndSet(false, true)) return;

        final String requestToken = token;
        Request request = new Request.Builder()
                .url("https://alasatergames.com/api/platform/waiting")
                .header("Authorization", "Bearer " + requestToken)
                .header("Accept", "application/json")
                .header("Cache-Control", "no-cache, no-store")
                .header("Pragma", "no-cache")
                .get()
                .build();

        Call call = http.newCall(request);
        activeCall = call;
        call.enqueue(new okhttp3.Callback() {
            @Override public void onFailure(Call call, IOException e) {
                activeCall = null;
                Log.w(TAG, "Could not read waiting tables", e);
                finishPoll(false);
            }

            @Override public void onResponse(Call call, Response response) {
                boolean success = false;
                try (Response r = response) {
                    if (!r.isSuccessful() || r.body() == null) {
                        if (r.code() == 401 || r.code() == 403) {
                            Log.w(TAG, "Waiting monitor authentication expired; waiting for refreshed session");
                        } else {
                            Log.w(TAG, "Waiting-list HTTP status: " + r.code());
                        }
                    } else if (!stopping && requestToken.equals(token)) {
                        JSONObject root = new JSONObject(r.body().string());
                        JSONArray tables = root.optJSONArray("tables");
                        if (tables != null) {
                            processTables(tables);
                            success = true;
                        }
                    }
                } catch (Exception e) {
                    Log.w(TAG, "Invalid waiting-list response", e);
                } finally {
                    activeCall = null;
                    finishPoll(success);
                }
            }
        });
    }

    private void finishPoll(boolean success) {
        pollInFlight.set(false);
        if (stopping || !monitorActive) return;
        SharedPreferences currentPrefs = prefs(this);
        if (!currentPrefs.getBoolean("enabled", true) || token.length() < 20) return;
        long delay;
        if (immediatePollRequested) {
            immediatePollRequested = false;
            delay = 0L;
        } else if (success) {
            consecutiveFailures = 0;
            delay = FAST_POLL_MS;
        } else {
            consecutiveFailures = Math.min(consecutiveFailures + 1, 5);
            delay = Math.min(MAX_RETRY_POLL_MS, 1_000L << consecutiveFailures);
        }
        handler.removeCallbacks(pollRunnable);
        handler.postDelayed(pollRunnable, delay);
    }

    private boolean isTrackedGame(String game) {
        if (game == null) return false;
        switch (game.toLowerCase(Locale.ROOT)) {
            case "billiards":
            case "pool":
            case "pool8":
            case "pool9":
            case "8ball":
            case "9ball":
            case "chess":
            case "konkan":
            case "tawla":
            case "backgammon":
            case "tavla":
                return true;
            default:
                return false;
        }
    }

    private String gameDisplayName(String game) {
        if (game == null) return "لعبة";
        switch (game.toLowerCase(Locale.ROOT)) {
            case "billiards":
            case "pool":
            case "pool8":
            case "pool9":
            case "8ball":
            case "9ball": return "بلياردو";
            case "chess": return "شطرنج";
            case "konkan": return "كونكان";
            case "tawla":
            case "backgammon":
            case "tavla": return "الزهر";
            default: return "لعبة";
        }
    }

    private void processTables(JSONArray tables) {
        SharedPreferences p = prefs(this);
        JSONObject previous = readSavedState(p.getString(TABLE_STATE_KEY, "{}"));
        JSONObject current = new JSONObject();
        List<AlertEvent> alerts = new ArrayList<>();
        Set<String> currentIds = new HashSet<>();

        for (int i = 0; i < tables.length(); i++) {
            JSONObject table = tables.optJSONObject(i);
            if (table == null) continue;
            String game = table.optString("game", "");
            if (!isTrackedGame(game)) continue;
            String id = table.optString("id", "").trim();
            if (id.isEmpty() || id.equals(ownWaitingRoomId)) continue;

            int count = table.optInt("count", 0);
            int capacity = table.optInt("capacity", 2);
            if (count < 1 || capacity < 1) continue;

            currentIds.add(id);
            JSONObject state = new JSONObject();
            try {
                state.put("game", game);
                state.put("count", count);
                state.put("capacity", capacity);
                state.put("entry", table.optInt("entry", 0));
                current.put(id, state);
            } catch (JSONException ignored) { }

            JSONObject old = previous.optJSONObject(id);
            if (old == null) {
                alerts.add(new AlertEvent(table, AlertEvent.NEW_TABLE));
            } else {
                int oldCount = old.optInt("count", count);
                if (count > oldCount) {
                    alerts.add(new AlertEvent(table, count >= capacity
                            ? AlertEvent.TABLE_FILLED : AlertEvent.PLAYER_JOINED));
                }
            }
        }

        // The waiting endpoint normally removes full rooms. If a room had only
        // one seat left and disappears, notify with qualified wording: it may
        // have filled, or its owner may have closed it.
        java.util.Iterator<String> oldIds = previous.keys();
        while (oldIds.hasNext()) {
            String oldId = oldIds.next();
            if (currentIds.contains(oldId) || oldId.equals(ownWaitingRoomId)) continue;
            JSONObject old = previous.optJSONObject(oldId);
            if (old == null) continue;
            int oldCount = old.optInt("count", 0);
            int capacity = old.optInt("capacity", 2);
            if (capacity > 0 && oldCount == capacity - 1 && oldCount > 0) {
                alerts.add(new AlertEvent(old, AlertEvent.DISAPPEARED_NEAR_FULL, oldId));
            }
        }

        p.edit().putString(TABLE_STATE_KEY, current.toString()).apply();
        Set<String> ids = new HashSet<>(currentIds);
        p.edit().putStringSet("active_ids", ids).apply();
        for (AlertEvent event : alerts) showTableNotification(event);
    }

    private JSONObject readSavedState(String json) {
        try { return new JSONObject(json == null ? "{}" : json); }
        catch (JSONException e) { return new JSONObject(); }
    }

    private void showTableNotification(AlertEvent event) {
        JSONObject table = event.table;
        String game = table.optString("game", "");
        String id = event.tableId != null ? event.tableId : table.optString("id", "");
        int count = table.optInt("count", 1);
        int capacity = table.optInt("capacity", 2);
        int entry = table.optInt("entry", 0);
        String gameName = gameDisplayName(game);

        String title;
        String body;
        switch (event.type) {
            case AlertEvent.PLAYER_JOINED:
                title = "انضم لاعب إلى طاولة " + gameName;
                body = "أصبح عدد اللاعبين " + count + " من " + capacity;
                break;
            case AlertEvent.TABLE_FILLED:
                title = "اكتملت طاولة " + gameName;
                body = "وصلت إلى " + count + " من " + capacity + " لاعبين";
                break;
            case AlertEvent.DISAPPEARED_NEAR_FULL:
                title = "طاولة " + gameName + " لم تعد في الانتظار";
                body = "اختفت بعد بقاء مقعد واحد؛ ربما انضم إليها لاعب أو أُغلقت";
                break;
            default:
                title = "طاولة " + gameName + " جديدة في الانتظار";
                body = "هناك " + count + " من " + capacity + " في الانتظار";
                break;
        }
        if (entry > 0) body += " · الدخول " + entry + " كوينز";
        body += " · اضغط لفتح الطاولة";

        Notification.Builder builder = notificationBuilder(CHANNEL_ALERTS)
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setCategory(Notification.CATEGORY_EVENT)
                .setColor(Color.rgb(211, 166, 70))
                .setContentIntent(openAppPendingIntent(id))
                .setWhen(System.currentTimeMillis());
        if (Build.VERSION.SDK_INT < 26) {
            builder.setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
        }

        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager != null && !id.isEmpty()) {
            int notificationId = 20_000 + (id.hashCode() & 0x3fffffff);
            manager.notify(notificationId, builder.build());
        }
    }

    private Notification.Builder notificationBuilder(String channelId) {
        return Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(this, channelId)
                : new Notification.Builder(this);
    }

    private void createChannels() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null) return;
        NotificationChannel status = new NotificationChannel(CHANNEL_STATUS,
                "مراقبة طاولات الانتظار", NotificationManager.IMPORTANCE_LOW);
        status.setDescription("إشعار دائم يوضح أن مراقبة الطاولات تعمل دون فتح جلسة ثانية");
        status.setShowBadge(false);
        manager.createNotificationChannel(status);

        NotificationChannel alerts = new NotificationChannel(CHANNEL_ALERTS,
                "دخول لاعبين وطاولات جديدة", NotificationManager.IMPORTANCE_HIGH);
        alerts.setDescription("تنبيه سريع عند ظهور طاولة أو انضمام لاعب أو امتلاء مقعد انتظار");
        alerts.enableVibration(true);
        alerts.enableLights(true);
        manager.createNotificationChannel(alerts);

    }

    private void stopMonitor() {
        stopping = true;
        monitorActive = false;
        immediatePollRequested = false;
        handler.removeCallbacksAndMessages(null);
        Call call = activeCall;
        activeCall = null;
        if (call != null) call.cancel();
        pollInFlight.set(false);
        stopForeground(true);
    }

    @Override public void onDestroy() {
        stopMonitor();
        if (http != null) http.dispatcher().cancelAll();
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    private static final class AlertEvent {
        static final int NEW_TABLE = 0;
        static final int PLAYER_JOINED = 1;
        static final int TABLE_FILLED = 2;
        static final int DISAPPEARED_NEAR_FULL = 3;
        final JSONObject table;
        final int type;
        final String tableId;
        AlertEvent(JSONObject table, int type) { this(table, type, null); }
        AlertEvent(JSONObject table, int type, String tableId) {
            this.table = table;
            this.type = type;
            this.tableId = tableId;
        }
    }
}
