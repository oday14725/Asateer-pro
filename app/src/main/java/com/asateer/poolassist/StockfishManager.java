package com.asateer.poolassist;

import android.app.Activity;
import android.util.Log;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.File;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;

/** Runs the bundled ARM64 Stockfish executable through its UCI text protocol. */
public final class StockfishManager implements AutoCloseable {
    private static final String TAG = "PoolAssistStockfish";
    private static final String ENGINE_FILE = "libstockfish.so";
    private static final int HANDSHAKE_TIMEOUT_SECONDS = 25;

    public interface JsPoster {
        void post(String javascript);
    }

    private final Activity activity;
    private final JsPoster jsPoster;
    private final ExecutorService commands = Executors.newSingleThreadExecutor();
    private final Object ioLock = new Object();

    private volatile Process process;
    private volatile BufferedWriter writer;
    private volatile boolean ready;
    private volatile boolean closing;
    private volatile CountDownLatch uciLatch;
    private volatile CountDownLatch readyLatch;
    private final AtomicLong nextRequestId = new AtomicLong(1);
    private volatile long activeRequestId;
    private volatile long cancelledThrough;

    public StockfishManager(Activity activity, JsPoster jsPoster) {
        this.activity = activity;
        this.jsPoster = jsPoster;
    }

    /** The executable is packaged in the APK and extracted to nativeLibraryDir. */
    public boolean isAvailable() {
        File executable = getExecutable();
        return executable.isFile() && executable.canExecute();
    }

    private File getExecutable() {
        return new File(activity.getApplicationInfo().nativeLibraryDir, ENGINE_FILE);
    }

    public long analyze(final String fen, final int requestedDepth) {
        if (fen == null || fen.length() > 160 || fen.indexOf('\n') >= 0 || fen.indexOf('\r') >= 0) {
            postStatus(false, "وضع الرقعة غير صالح للمحرك");
            return -1;
        }
        final long requestId = nextRequestId.getAndIncrement();
        final int depth = Math.max(1, Math.min(50, requestedDepth));
        commands.execute(() -> {
            try {
                if (requestId <= cancelledThrough) return;
                ensureReady();
                synchronized (ioLock) {
                    if (requestId <= cancelledThrough) return;
                    if (activeRequestId != 0) {
                        writeLocked("stop");
                        activeRequestId = 0;
                    }
                    activeRequestId = requestId;
                    writeLocked("position fen " + fen);
                    writeLocked("go depth " + depth);
                }
                postStatus(true, "Stockfish يحلل — Depth " + depth);
            } catch (Exception e) {
                Log.e(TAG, "Could not start Stockfish analysis", e);
                synchronized (ioLock) {
                    activeRequestId = 0;
                    closeProcessLocked();
                }
                if (requestId > cancelledThrough) {
                    postStatus(false, "تعذّر تشغيل Stockfish: " + safeMessage(e));
                }
            }
        });
        return requestId;
    }

    public void stopSearch() {
        synchronized (ioLock) {
            cancelledThrough = nextRequestId.get() - 1;
            activeRequestId = 0;
            if (writer != null && processIsAlive()) {
                try {
                    writeLocked("stop");
                    writeLocked("quit");
                } catch (IOException e) {
                    Log.w(TAG, "Could not stop Stockfish cleanly", e);
                }
            }
            // A fresh process on the next start prevents an old bestmove line
            // from being mistaken for the result of a newer search.
            closeProcessLocked();
        }
        postStatus(false, "تم إيقاف اللعب الآلي");
    }

    private void ensureReady() throws Exception {
        synchronized (ioLock) {
            if (ready && processIsAlive()) return;
            if (closing) throw new IOException("تم إغلاق مدير المحرك");
            if (!isAvailable()) {
                throw new IOException("لم يتم تضمين المحرك داخل APK؛ راجع تعليمات libstockfish.so");
            }

            closeProcessLocked();
            uciLatch = new CountDownLatch(1);
            readyLatch = new CountDownLatch(1);
            File executable = getExecutable();
            ProcessBuilder builder = new ProcessBuilder(executable.getAbsolutePath());
            builder.redirectErrorStream(true);
            process = builder.start();
            writer = new BufferedWriter(new OutputStreamWriter(
                    process.getOutputStream(), StandardCharsets.UTF_8));
            final Process started = process;
            final CountDownLatch startedUciLatch = uciLatch;
            final CountDownLatch startedReadyLatch = readyLatch;
            Thread reader = new Thread(
                    () -> readOutput(started, startedUciLatch, startedReadyLatch),
                    "Stockfish-UCI-Reader");
            reader.setDaemon(true);
            reader.start();
            writeLocked("uci");
        }

        CountDownLatch uci = uciLatch;
        if (uci == null || !uci.await(HANDSHAKE_TIMEOUT_SECONDS, TimeUnit.SECONDS)) {
            throw new IOException("لم يستجب المحرك لأمر uci");
        }
        synchronized (ioLock) {
            if (!processIsAlive()) throw new IOException("توقف المحرك أثناء التهيئة");
            writeLocked("isready");
        }
        CountDownLatch isReady = readyLatch;
        if (isReady == null || !isReady.await(HANDSHAKE_TIMEOUT_SECONDS, TimeUnit.SECONDS)) {
            throw new IOException("لم يستجب المحرك لأمر isready");
        }
        synchronized (ioLock) {
            if (!processIsAlive()) throw new IOException("توقف المحرك بعد التهيئة");
            ready = true;
        }
        postStatus(true, "Stockfish جاهز");
    }

    private void readOutput(Process owner, CountDownLatch ownerUciLatch,
                            CountDownLatch ownerReadyLatch) {
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(
                owner.getInputStream(), StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                synchronized (ioLock) {
                    // Ignore delayed output from an earlier process after a restart.
                    if (process != owner) return;
                }
                Log.d(TAG, line);
                if ("uciok".equals(line.trim())) {
                    if (ownerUciLatch != null) ownerUciLatch.countDown();
                } else if ("readyok".equals(line.trim())) {
                    if (ownerReadyLatch != null) ownerReadyLatch.countDown();
                } else if (line.startsWith("bestmove ")) {
                    String[] parts = line.trim().split("\\s+");
                    String move = parts.length > 1 ? parts[1] : "(none)";
                    long requestId;
                    synchronized (ioLock) {
                        // Re-check ownership in the same critical section as request lookup.
                        if (process != owner) return;
                        requestId = activeRequestId;
                        activeRequestId = 0;
                    }
                    if (requestId != 0 && !"(none)".equals(move)) {
                        postBestMove(requestId, move);
                    } else if (requestId != 0) {
                        postStatus(false, "لا توجد نقلة قانونية للمحرك");
                    }
                }
            }
        } catch (IOException e) {
            if (!closing) Log.e(TAG, "Stockfish output reader stopped", e);
        } finally {
            synchronized (ioLock) {
                if (process == owner) {
                    ready = false;
                    writer = null;
                    process = null;
                    activeRequestId = 0;
                }
            }
        }
    }

    private void writeLocked(String command) throws IOException {
        if (writer == null) throw new IOException("قناة UCI غير متاحة");
        writer.write(command);
        writer.newLine();
        writer.flush();
    }

    private boolean processIsAlive() {
        Process current = process;
        if (current == null) return false;
        try {
            current.exitValue();
            return false;
        } catch (IllegalThreadStateException stillRunning) {
            return true;
        }
    }

    private void closeProcessLocked() {
        ready = false;
        activeRequestId = 0;
        CountDownLatch oldUciLatch = uciLatch;
        CountDownLatch oldReadyLatch = readyLatch;
        if (oldUciLatch != null) oldUciLatch.countDown();
        if (oldReadyLatch != null) oldReadyLatch.countDown();
        Process old = process;
        process = null;
        writer = null;
        if (old != null) {
            try { old.destroy(); } catch (Exception ignored) { }
        }
    }

    private void postBestMove(long requestId, String move) {
        String quoted = JSONObject.quote(move);
        jsPoster.post("if(window.__stockfishBestMove)window.__stockfishBestMove(" + requestId + "," + quoted + ");");
    }

    private void postStatus(boolean ok, String message) {
        jsPoster.post("if(window.__stockfishEngineStatus)window.__stockfishEngineStatus(" + ok + "," + JSONObject.quote(message) + ");");
    }

    private String safeMessage(Exception e) {
        String message = e.getMessage();
        if (message == null || message.trim().isEmpty()) return e.getClass().getSimpleName();
        return message.replace('\n', ' ').replace('\r', ' ');
    }

    @Override
    public void close() {
        closing = true;
        commands.shutdownNow();
        synchronized (ioLock) {
            activeRequestId = 0;
            if (writer != null) {
                try { writeLocked("quit"); } catch (IOException ignored) { }
            }
            closeProcessLocked();
        }
    }
}
