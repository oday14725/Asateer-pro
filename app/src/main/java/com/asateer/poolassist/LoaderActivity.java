package com.asateer.poolassist;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.media.projection.MediaProjectionManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

/** Standalone loader: starts a local screen-capture overlay on top of the original game APK. */
public final class LoaderActivity extends Activity {
    private static final String ORIGINAL_GAME_PACKAGE="com.alasatergames.app";
    private static final int REQUEST_OVERLAY=8210;
    private static final int REQUEST_CAPTURE=8211;
    private boolean continueAfterOverlaySettings;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(Color.rgb(14,22,33));
        getWindow().setNavigationBarColor(Color.rgb(8,13,19));
        buildUi();
    }

    private void buildUi() {
        int pad=dp(20);
        LinearLayout content=new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(pad,pad,pad,pad);
        content.setBackgroundColor(Color.rgb(14,22,33));

        TextView title=new TextView(this);
        title.setText("Asateer Local Loader");
        title.setTextColor(Color.rgb(245,218,162));
        title.setTextSize(25);title.setTypeface(Typeface.DEFAULT,Typeface.BOLD);
        content.addView(title,new LinearLayout.LayoutParams(-1,-2));

        TextView subtitle=new TextView(this);
        subtitle.setText("مساعد بلياردو مستقل يعمل فوق التطبيق الرسمي، دون قراءة حالة اللعبة من الموقع أو حقن JavaScript في صفحة البلياردو.");
        subtitle.setTextColor(Color.WHITE);subtitle.setTextSize(15);
        subtitle.setPadding(0,dp(12),0,dp(18));
        content.addView(subtitle,new LinearLayout.LayoutParams(-1,-2));

        Button billiards=button("تشغيل مساعد البلياردو فوق التطبيق الرسمي");
        billiards.setOnClickListener(v->startBilliardsOverlay());
        content.addView(billiards,buttonLayout());

        TextView note=new TextView(this);
        note.setText("سيطلب أندرويد إذن الظهور فوق التطبيقات وإذن مشاركة الشاشة. بعد ذلك عاير الطاولة بلمس زوايا سطح القماش الأربع. لا تُرسل الصور أو إحداثيات الكرات إلى أي خادم.");
        note.setTextColor(Color.rgb(205,213,224));note.setTextSize(13);
        note.setPadding(0,dp(12),0,dp(18));
        content.addView(note,new LinearLayout.LayoutParams(-1,-2));

        Button chess=button("فتح منصة الأساطير للعب العادي");
        chess.setOnClickListener(v->startActivity(new Intent(this,MainActivity.class)));
        content.addView(chess,buttonLayout());

        Button stop=button("إيقاف طبقة البلياردو");
        stop.setOnClickListener(v->{
            stopService(new Intent(this,PoolOverlayService.class));
            Toast.makeText(this,"تم طلب إيقاف المساعد المحلي",Toast.LENGTH_SHORT).show();
        });
        content.addView(stop,buttonLayout());

        TextView foot=new TextView(this);
        foot.setText("البلياردو: رؤية حاسوبية محلية تجريبية + Pool Engine C++ المحلي. الشطرنج: المسار السابق دون تعديل محركه أو ملفات واجهته.");
        foot.setTextColor(Color.rgb(145,160,178));foot.setTextSize(12);
        foot.setPadding(0,dp(22),0,0);
        content.addView(foot,new LinearLayout.LayoutParams(-1,-2));

        ScrollView scroll=new ScrollView(this);
        scroll.setFillViewport(true);scroll.addView(content);
        setContentView(scroll);
    }

    private void startBilliardsOverlay() {
        Intent launch=getPackageManager().getLaunchIntentForPackage(ORIGINAL_GAME_PACKAGE);
        if(launch==null) {
            Toast.makeText(this,"لم يتم العثور على التطبيق الرسمي com.alasatergames.app. ثبّت APK الأصلي أولاً.",Toast.LENGTH_LONG).show();
            return;
        }
        if(!Settings.canDrawOverlays(this)) {
            continueAfterOverlaySettings=true;
            Intent settings=new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:"+getPackageName()));
            startActivityForResult(settings,REQUEST_OVERLAY);
            return;
        }
        requestScreenCapture();
    }

    private void requestScreenCapture() {
        MediaProjectionManager manager=(MediaProjectionManager)getSystemService(MEDIA_PROJECTION_SERVICE);
        if(manager==null) {
            Toast.makeText(this,"ميزة التقاط الشاشة غير متاحة على هذا الجهاز",Toast.LENGTH_LONG).show();
            return;
        }
        startActivityForResult(manager.createScreenCaptureIntent(),REQUEST_CAPTURE);
    }

    @Override protected void onActivityResult(int requestCode,int resultCode,Intent data) {
        super.onActivityResult(requestCode,resultCode,data);
        if(requestCode==REQUEST_OVERLAY) {
            boolean resume=continueAfterOverlaySettings;
            continueAfterOverlaySettings=false;
            if(resume&&Settings.canDrawOverlays(this))requestScreenCapture();
            else if(resume)Toast.makeText(this,"يلزم السماح بالظهور فوق التطبيقات لتشغيل الطبقة",Toast.LENGTH_LONG).show();
            return;
        }
        if(requestCode==REQUEST_CAPTURE) {
            if(resultCode!=RESULT_OK||data==null) {
                Toast.makeText(this,"لم تمنح إذن مشاركة الشاشة؛ لم يبدأ الالتقاط",Toast.LENGTH_LONG).show();
                return;
            }
            Intent service=new Intent(this,PoolOverlayService.class);
            service.putExtra(PoolOverlayService.EXTRA_RESULT_CODE,resultCode);
            service.putExtra(PoolOverlayService.EXTRA_RESULT_DATA,data);
            try {
                if(Build.VERSION.SDK_INT>=26)startForegroundService(service);
                else startService(service);
                Intent launch=getPackageManager().getLaunchIntentForPackage(ORIGINAL_GAME_PACKAGE);
                if(launch!=null) {
                    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
                    startActivity(launch);
                }
                Toast.makeText(this,"بدأ المساعد المحلي. اضغط مطولاً على زر 🎱 لإيقافه.",Toast.LENGTH_LONG).show();
            } catch(Exception e) {
                Toast.makeText(this,"تعذّر بدء الطبقة: "+e.getMessage(),Toast.LENGTH_LONG).show();
            }
        }
    }

    private Button button(String label) {
        Button b=new Button(this);
        b.setText(label);b.setAllCaps(false);b.setTextSize(15);
        b.setTextColor(Color.WHITE);
        b.setBackgroundTintList(android.content.res.ColorStateList.valueOf(Color.rgb(43,67,86)));
        return b;
    }
    private LinearLayout.LayoutParams buttonLayout() {
        LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,dp(54));
        p.bottomMargin=dp(8);return p;
    }
    private int dp(int value){return Math.round(value*getResources().getDisplayMetrics().density);}
}