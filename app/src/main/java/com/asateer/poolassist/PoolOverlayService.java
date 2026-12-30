package com.asateer.poolassist;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.Image;
import android.media.ImageReader;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.Looper;
import android.os.Parcelable;
import android.util.DisplayMetrics;
import android.util.Log;
import android.view.Gravity;
import android.content.res.Configuration;
import android.view.WindowManager;
import android.widget.TextView;
import android.widget.Toast;
import org.json.JSONObject;
import java.nio.ByteBuffer;
import java.util.concurrent.atomic.AtomicBoolean;

/** Screen capture, CV detection, native prediction and drawing all stay on-device. */
public final class PoolOverlayService extends Service {
    public static final String EXTRA_RESULT_CODE="projection_result_code";
    public static final String EXTRA_RESULT_DATA="projection_result_data";
    public static final String ACTION_STOP="com.asateer.poolassist.STOP_LOCAL_POOL_OVERLAY";
    private static final String TAG="AsateerLocalPool";
    private static final String CHANNEL="local_pool_overlay";
    private static final int NOTIFICATION_ID=48120;
    private static final String PREFS="local_pool_overlay";
    private static final String KEY_CALIBRATION="table_quad";

    private WindowManager windowManager;
    private DisplayManager displayManager;
    private DisplayManager.DisplayListener displayListener;
    private int captureWidth;
    private int captureHeight;
    private PoolOverlayView drawingView;
    private TextView bubble;
    private WindowManager.LayoutParams drawingParams;
    private WindowManager.LayoutParams bubbleParams;
    private MediaProjection projection;
    private VirtualDisplay virtualDisplay;
    private ImageReader imageReader;
    private HandlerThread captureThread;
    private Handler captureHandler;
    private final AtomicBoolean processing=new AtomicBoolean(false);
    private final PoolScreenVision detector=new PoolScreenVision();
    private PoolCalibration calibration;
    private long lastFrameAt;
    private boolean overlaysAdded;

    @Override public void onCreate() {
        super.onCreate();
        createNotificationChannel();
        Notification notification=buildNotification();
        if(Build.VERSION.SDK_INT>=29) {
            startForeground(NOTIFICATION_ID,notification,ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
        } else {
            startForeground(NOTIFICATION_ID,notification);
        }
        windowManager=(WindowManager)getSystemService(WINDOW_SERVICE);
        displayManager=(DisplayManager)getSystemService(DISPLAY_SERVICE);
        displayListener=new DisplayManager.DisplayListener() {
            @Override public void onDisplayAdded(int id) {}
            @Override public void onDisplayRemoved(int id) {}
            @Override public void onDisplayChanged(int id) {
                if(id==android.view.Display.DEFAULT_DISPLAY && captureHandler!=null)
                    captureHandler.post(PoolOverlayService.this::restartScreenReader);
            }
        };
        captureThread=new HandlerThread("AsateerPoolScreenCV");
        captureThread.start();
        captureHandler=new Handler(captureThread.getLooper());
        if(displayManager!=null)displayManager.registerDisplayListener(displayListener,new Handler(Looper.getMainLooper()));
        addOverlayWindows();
    }

    @Override public int onStartCommand(Intent intent,int flags,int startId) {
        if(intent==null){stopSelf();return START_NOT_STICKY;}
        if(ACTION_STOP.equals(intent.getAction())){stopSelf();return START_NOT_STICKY;}
        int resultCode=intent.getIntExtra(EXTRA_RESULT_CODE,0);
        Parcelable payload=intent.getParcelableExtra(EXTRA_RESULT_DATA);
        if(!(payload instanceof Intent) || resultCode!=android.app.Activity.RESULT_OK) {
            Log.e(TAG,"Missing MediaProjection permission result");
            stopSelf();
            return START_NOT_STICKY;
        }
        if(projection!=null)return START_NOT_STICKY;
        try {
            MediaProjectionManager manager=(MediaProjectionManager)getSystemService(Context.MEDIA_PROJECTION_SERVICE);
            projection=manager.getMediaProjection(resultCode,(Intent)payload);
            if(projection==null)throw new IllegalStateException("MediaProjection was not granted");
            projection.registerCallback(new MediaProjection.Callback(){
                @Override public void onStop(){stopSelf();}
            },captureHandler);
            startScreenReader();
        } catch(Exception e) {
            Log.e(TAG,"Could not start local screen capture",e);
            Toast.makeText(this,"تعذّر بدء التقاط الشاشة: "+e.getMessage(),Toast.LENGTH_LONG).show();
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    private void addOverlayWindows() {
        if(windowManager==null||overlaysAdded)return;
        DisplayMetrics dm=new DisplayMetrics();
        windowManager.getDefaultDisplay().getRealMetrics(dm);
        drawingView=new PoolOverlayView(this);
        String saved=getSharedPreferences(PREFS,MODE_PRIVATE).getString(KEY_CALIBRATION,null);
        calibration=PoolCalibration.parse(saved);
        drawingView.setCalibration(calibration);
        drawingView.setCalibrationListener(value->{
            calibration=value;
            getSharedPreferences(PREFS,MODE_PRIVATE).edit().putString(KEY_CALIBRATION,value.serialize()).apply();
            setDrawingTouchEnabled(false);
            if(bubble!=null)bubble.setVisibility(android.view.View.VISIBLE);
            Toast.makeText(this,"تم حفظ معايرة طاولة البلياردو محلياً",Toast.LENGTH_SHORT).show();
        });

        int drawFlags=WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                |WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                |WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
                |WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS
                |WindowManager.LayoutParams.FLAG_SECURE;
        drawingParams=new WindowManager.LayoutParams(WindowManager.LayoutParams.MATCH_PARENT,WindowManager.LayoutParams.MATCH_PARENT,
                overlayType(),drawFlags,PixelFormat.TRANSLUCENT);
        drawingParams.gravity=Gravity.TOP|Gravity.START;
        drawingParams.alpha=0.72f;
        drawingParams.setTitle("Asateer local billiards drawing");
        windowManager.addView(drawingView,drawingParams);

        bubble=new TextView(this);
        bubble.setText("🎱");
        bubble.setTextSize(23);
        bubble.setTextColor(Color.WHITE);
        bubble.setGravity(Gravity.CENTER);
        GradientDrawable bg=new GradientDrawable();
        bg.setShape(GradientDrawable.OVAL);
        bg.setColor(0xee172536);
        bg.setStroke(3,0xffe6c16f);
        bubble.setBackground(bg);
        bubble.setContentDescription("معايرة أو إيقاف مساعد البلياردو المحلي");
        bubble.setOnClickListener(v->beginCalibration());
        bubble.setOnLongClickListener(v->{stopSelf();return true;});
        bubbleParams=new WindowManager.LayoutParams(dp(54),dp(54),overlayType(),
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        |WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
                        |WindowManager.LayoutParams.FLAG_SECURE,
                PixelFormat.TRANSLUCENT);
        bubbleParams.gravity=Gravity.TOP|Gravity.END;
        bubbleParams.x=dp(12);bubbleParams.y=dp(120);
        bubbleParams.setTitle("Asateer local pool controls");
        windowManager.addView(bubble,bubbleParams);
        overlaysAdded=true;

        if(calibration==null)beginCalibration();
        else drawingView.setStatus("محلي · جاهز لتحليل البلياردو");
    }

    private void beginCalibration() {
        if(drawingView==null)return;
        drawingView.beginCalibration();
        if(bubble!=null)bubble.setVisibility(android.view.View.GONE);
        setDrawingTouchEnabled(true);
        Toast.makeText(this,"المس زوايا القماش بالترتيب: أعلى اليسار، أعلى اليمين، أسفل اليمين، أسفل اليسار. اضغط مطولاً على 🎱 للإيقاف.",Toast.LENGTH_LONG).show();
    }

    private void setDrawingTouchEnabled(boolean enabled) {
        if(drawingParams==null||drawingView==null)return;
        if(enabled) drawingParams.flags &= ~WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;
        else drawingParams.flags |= WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;
        try{windowManager.updateViewLayout(drawingView,drawingParams);}catch(Exception e){Log.w(TAG,"Overlay touch mode update failed",e);}
    }

    private void startScreenReader() {
        DisplayMetrics dm=new DisplayMetrics();
        windowManager.getDefaultDisplay().getRealMetrics(dm);
        int width=dm.widthPixels,height=dm.heightPixels;
        captureWidth=width;captureHeight=height;
        imageReader=ImageReader.newInstance(width,height,PixelFormat.RGBA_8888,2);
        imageReader.setOnImageAvailableListener(this::onImageAvailable,captureHandler);
        virtualDisplay=projection.createVirtualDisplay("AsateerLocalPoolCapture",width,height,dm.densityDpi,
                DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,imageReader.getSurface(),null,captureHandler);
        Log.i(TAG,"Local capture started at "+width+"x"+height);
    }

    private void restartScreenReader() {
        if(projection==null||captureHandler==null||virtualDisplay==null)return;
        DisplayMetrics dm=new DisplayMetrics();
        windowManager.getDefaultDisplay().getRealMetrics(dm);
        boolean sizeChanged=dm.widthPixels!=captureWidth||dm.heightPixels!=captureHeight;
        ImageReader replacement=null;
        try {
            replacement=ImageReader.newInstance(dm.widthPixels,dm.heightPixels,PixelFormat.RGBA_8888,2);
            replacement.setOnImageAvailableListener(this::onImageAvailable,captureHandler);
            // Android 14 permits one VirtualDisplay per projection grant; resize and
            // replace its surface instead of creating a second display on rotation.
            virtualDisplay.resize(dm.widthPixels,dm.heightPixels,dm.densityDpi);
            virtualDisplay.setSurface(replacement.getSurface());
            ImageReader previous=imageReader;
            imageReader=replacement;
            captureWidth=dm.widthPixels;captureHeight=dm.heightPixels;
            if(previous!=null)previous.close();
            lastFrameAt=0;
            if(sizeChanged) {
                calibration=null;
                getSharedPreferences(PREFS,MODE_PRIVATE).edit().remove(KEY_CALIBRATION).apply();
                if(drawingView!=null) {
                    drawingView.setCalibration(null);
                    beginCalibration();
                }
            }
        } catch(Exception e) {
            if(replacement!=null)try{replacement.close();}catch(Exception ignored){}
            Log.e(TAG,"Could not resize local screen capture",e);
        }
    }

    private void onImageAvailable(ImageReader reader) {
        Image image=null;
        boolean claimed=false;
        try {
            image=reader.acquireLatestImage();
            if(image==null)return;
            long now=System.currentTimeMillis();
            if(now-lastFrameAt<180||!processing.compareAndSet(false,true))return;
            claimed=true;
            lastFrameAt=now;
            int width=image.getWidth(),height=image.getHeight();
            int[] pixels=copyRgba(image,width,height);
            image.close();image=null;
            if(!captureHandler.post(()->analyzeFrame(pixels,width,height)))processing.set(false);
            else claimed=false;
        } catch(Exception e) {
            Log.w(TAG,"Screen frame skipped",e);
            if(claimed)processing.set(false);
        } finally {
            if(image!=null)image.close();
        }
    }

    private static int[] copyRgba(Image image,int width,int height) {
        Image.Plane plane=image.getPlanes()[0];
        ByteBuffer buffer=plane.getBuffer();
        int rowStride=plane.getRowStride(),pixelStride=plane.getPixelStride();
        int[] pixels=new int[width*height];
        for(int y=0;y<height;y++) {
            int row=y*rowStride;
            for(int x=0;x<width;x++) {
                int at=row+x*pixelStride;
                int r=buffer.get(at)&255,g=buffer.get(at+1)&255,b=buffer.get(at+2)&255,a=buffer.get(at+3)&255;
                pixels[y*width+x]=(a<<24)|(r<<16)|(g<<8)|b;
            }
        }
        return pixels;
    }

    private void analyzeFrame(int[] pixels,int width,int height) {
        try {
            PoolCalibration active=calibration;
            if(active==null||drawingView==null)return;
            PoolScreenVision.Result seen=detector.detect(pixels,width,height,active);
            if(!seen.cueFound) {
                drawingView.post(()->drawingView.setPrediction(null,"محلي · لم تُكتشف الكرة البيضاء بوضوح"));
                return;
            }
            if(!seen.aimFound) {
                drawingView.post(()->drawingView.setPrediction(null,"محلي · حرّك العصا لتحديد اتجاه التصويب"));
                return;
            }
            if(seen.balls.size()<2) {
                drawingView.post(()->drawingView.setPrediction(null,"محلي · الكرات المكتشفة: "+seen.balls.size()));
                return;
            }
            double[] flat=new double[seen.balls.size()*6];
            for(int i=0;i<seen.balls.size();i++) {
                PoolScreenVision.Ball b=seen.balls.get(i);
                int k=i*6;
                flat[k]=b.id;flat[k+1]=b.x;flat[k+2]=b.y;
                flat[k+3]=0;flat[k+4]=0;flat[k+5]=0;
            }
            String prediction=NativePoolEngine.predictLocal(flat,seen.dx,seen.dy,seen.power,0,0);
            JSONObject parsed=new JSONObject(prediction);
            if(parsed.has("error")) {
                drawingView.post(()->drawingView.setPrediction(null,"محلي · "+parsed.optString("error")));
            } else {
                String label="محلي · "+seen.balls.size()+" كرة · القوة "+Math.round(seen.power*100)+"%";
                drawingView.post(()->drawingView.setPrediction(prediction,label));
            }
        } catch(Exception e) {
            Log.e(TAG,"Local billiards analysis failed",e);
            if(drawingView!=null)drawingView.post(()->drawingView.setPrediction(null,"تعذّر تحليل الإطار"));
        } finally {
            processing.set(false);
        }
    }

    private int overlayType() {
        return Build.VERSION.SDK_INT>=26?WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                :WindowManager.LayoutParams.TYPE_PHONE;
    }

    private int dp(int value){return Math.round(value*getResources().getDisplayMetrics().density);}

    private void createNotificationChannel() {
        if(Build.VERSION.SDK_INT<26)return;
        NotificationChannel channel=new NotificationChannel(CHANNEL,"مساعد البلياردو المحلي",NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("إشعار دائم أثناء التقاط الشاشة وتحليل البلياردو على الجهاز");
        channel.setShowBadge(false);
        NotificationManager manager=getSystemService(NotificationManager.class);
        if(manager!=null)manager.createNotificationChannel(channel);
    }

    private Notification buildNotification() {
        Intent open=new Intent(this,LoaderActivity.class);
        PendingIntent pending=PendingIntent.getActivity(this,48120,open,
                PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder builder=Build.VERSION.SDK_INT>=26
                ?new Notification.Builder(this,CHANNEL):new Notification.Builder(this);
        return builder.setSmallIcon(android.R.drawable.ic_menu_view)
                .setContentTitle("مساعد البلياردو المحلي يعمل")
                .setContentText("التقاط وتحليل الشاشة يتمان على هذا الجهاز فقط")
                .setContentIntent(pending).setOngoing(true).setOnlyAlertOnce(true).build();
    }

    @Override public void onDestroy() {
        if(displayManager!=null&&displayListener!=null) {
            try{displayManager.unregisterDisplayListener(displayListener);}catch(Exception ignored){}
        }
        try{if(virtualDisplay!=null)virtualDisplay.release();}catch(Exception ignored){}
        virtualDisplay=null;
        try{if(imageReader!=null)imageReader.close();}catch(Exception ignored){}
        imageReader=null;
        try{if(projection!=null)projection.stop();}catch(Exception ignored){}
        projection=null;
        if(windowManager!=null) {
            try{if(drawingView!=null)windowManager.removeView(drawingView);}catch(Exception ignored){}
            try{if(bubble!=null)windowManager.removeView(bubble);}catch(Exception ignored){}
        }
        drawingView=null;bubble=null;
        if(captureThread!=null){captureThread.quitSafely();captureThread=null;}
        stopForeground(true);
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent){return null;}
}