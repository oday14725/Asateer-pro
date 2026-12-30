package com.asateer.poolassist;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PointF;
import android.graphics.RectF;
import android.view.MotionEvent;
import android.view.View;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.HashSet;
import java.util.Set;
import java.util.ArrayList;
import java.util.List;

/** Non-interactive full-screen drawing surface; it intercepts touches only during four-point calibration. */
public final class PoolOverlayView extends View {
    public interface CalibrationListener { void onCalibrated(PoolCalibration calibration); }

    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final List<PointF> taps = new ArrayList<>(4);
    private PoolCalibration calibration;
    private JSONObject prediction;
    private String status = "المساعد المحلي جاهز";
    private boolean calibrating;
    private CalibrationListener listener;

    public PoolOverlayView(Context context) {
        super(context);
        setWillNotDraw(false);
    }

    public void setCalibrationListener(CalibrationListener callback) { listener=callback; }
    public void setCalibration(PoolCalibration value) { calibration=value; invalidate(); }
    public PoolCalibration getCalibration() { return calibration; }
    public boolean isCalibrating() { return calibrating; }

    public void beginCalibration() {
        taps.clear();
        calibrating=true;
        status="حدد زوايا سطح اللعب بالترتيب";
        invalidate();
    }

    public void setPrediction(String json, String label) {
        try { prediction=json==null?null:new JSONObject(json); }
        catch (Exception ignored) { prediction=null; }
        status=label==null?"تحليل محلي":label;
        postInvalidate();
    }

    public void setStatus(String label) {
        status=label==null?"":label;
        postInvalidate();
    }

    @Override public boolean onTouchEvent(MotionEvent event) {
        if(!calibrating)return false;
        if(event.getAction()==MotionEvent.ACTION_UP) {
            taps.add(new PointF(event.getX(),event.getY()));
            if(taps.size()==4) {
                PoolCalibration result=PoolCalibration.create(taps);
                if(result!=null) {
                    calibration=result;
                    calibrating=false;
                    if(listener!=null)listener.onCalibrated(result);
                    invalidate();
                } else {
                    taps.clear();
                    status="المعايرة غير صالحة؛ أعد تحديد الزوايا الأربع";
                    invalidate();
                }
            } else {
                status="نقطة "+taps.size()+" من 4";
                invalidate();
            }
            return true;
        }
        return true;
    }

    @Override protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        if(calibrating) {
            drawCalibration(canvas);
            return;
        }
        if(calibration==null) {
            drawStatus(canvas,"اضغط زر المساعد لمعايرة الطاولة");
            return;
        }
        if(prediction!=null)drawPrediction(canvas,prediction);
        drawStatus(canvas,status);
    }

    private void drawCalibration(Canvas c) {
        paint.setColor(0x99000000);paint.setStyle(Paint.Style.FILL);
        c.drawRect(0,0,getWidth(),getHeight(),paint);
        paint.setColor(Color.WHITE);paint.setTextSize(17);paint.setTextAlign(Paint.Align.CENTER);
        c.drawText("معايرة البلياردو — المس زوايا سطح القماش",getWidth()/2f,58,paint);
        paint.setTextSize(13);
        c.drawText("1 أعلى اليسار  →  2 أعلى اليمين  →  3 أسفل اليمين  →  4 أسفل اليسار",
                getWidth()/2f,84,paint);
        for(int i=0;i<taps.size();i++) {
            PointF p=taps.get(i);
            paint.setColor(Color.YELLOW);paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(3);
            c.drawCircle(p.x,p.y,13,paint);
            paint.setStyle(Paint.Style.FILL);paint.setTextAlign(Paint.Align.CENTER);paint.setTextSize(15);
            c.drawText(String.valueOf(i+1),p.x,p.y+5,paint);
        }
    }

    private void drawPrediction(Canvas canvas,JSONObject pred) {
        double radius=screenRadius();
        JSONArray paths=pred.optJSONArray("paths");
        if(paths!=null)for(int i=0;i<paths.length();i++) {
            JSONObject item=paths.optJSONObject(i);if(item==null)continue;
            int id=item.optInt("id",-1);
            JSONArray points=item.optJSONArray("points");
            if(points==null||points.length()<2)continue;
            Path path=new Path();boolean started=false;
            for(int j=0;j<points.length();j++) {
                JSONObject point=points.optJSONObject(j);if(point==null)continue;
                PointF p=calibration.toScreen(point.optDouble("x",0),point.optDouble("y",0));
                if(!Float.isFinite(p.x)||!Float.isFinite(p.y))continue;
                if(!started){path.moveTo(p.x,p.y);started=true;}else path.lineTo(p.x,p.y);
            }
            if(!started)continue;
            int color=colorFor(id);
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeWidth(id==0?3.2f:2.6f);
            paint.setStrokeCap(Paint.Cap.ROUND);paint.setStrokeJoin(Paint.Join.ROUND);
            paint.setColor(withAlpha(color,id==0?235:205));
            paint.setShadowLayer(5,0,0,color);
            canvas.drawPath(path,paint);
            paint.clearShadowLayer();
        }

        Set<Integer> moved=new HashSet<>();
        if(paths!=null)for(int i=0;i<paths.length();i++) {
            JSONObject item=paths.optJSONObject(i);if(item==null)continue;
            JSONArray points=item.optJSONArray("points");
            if(points==null||points.length()<2)continue;
            JSONObject first=points.optJSONObject(0);
            if(first==null)continue;
            for(int j=1;j<points.length();j++) {
                JSONObject point=points.optJSONObject(j);if(point==null)continue;
                double dx=point.optDouble("x",0)-first.optDouble("x",0);
                double dy=point.optDouble("y",0)-first.optDouble("y",0);
                if(dx*dx+dy*dy>4.0){moved.add(item.optInt("id",-1));break;}
            }
        }

        JSONArray finals=pred.optJSONArray("finalBalls");
        if(finals!=null)for(int i=0;i<finals.length();i++) {
            JSONObject ball=finals.optJSONObject(i);if(ball==null)continue;
            int id=ball.optInt("id",-1);
            if(!moved.contains(id))continue;
            PointF p=calibration.toScreen(ball.optDouble("x",0),ball.optDouble("y",0));
            if(!Float.isFinite(p.x)||!Float.isFinite(p.y))continue;
            int color=colorFor(id);
            float r=(float)(radius+5.0);
            paint.setShadowLayer(5,0,0,color);
            if(id>8) {
                paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(3.0f);
                paint.setColor(withAlpha(color,235));
                canvas.drawCircle(p.x,p.y,r,paint);
            } else {
                paint.setStyle(Paint.Style.FILL);paint.setColor(withAlpha(color,id==0?58:115));
                canvas.drawCircle(p.x,p.y,r,paint);
                paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(2.5f);
                paint.setColor(withAlpha(color,245));
                canvas.drawCircle(p.x,p.y,r,paint);
            }
            paint.clearShadowLayer();
            paint.setStyle(Paint.Style.FILL);paint.setTextAlign(Paint.Align.CENTER);
            paint.setTextSize(10);paint.setFakeBoldText(true);
            paint.setColor(id==8?Color.WHITE:Color.WHITE);
            canvas.drawText(id==0?"●":String.valueOf(id),p.x,p.y+3.5f,paint);
            paint.setFakeBoldText(false);
        }
    }

    private double screenRadius() {
        PointF a=calibration.toScreen(100,100),b=calibration.toScreen(117,100);
        PointF c=calibration.toScreen(100,100),d=calibration.toScreen(100,117);
        return (Math.hypot(b.x-a.x,b.y-a.y)+Math.hypot(d.x-c.x,d.y-c.y))*0.5;
    }

    private void drawStatus(Canvas c,String label) {
        if(label==null||label.isEmpty())return;
        paint.setTextAlign(Paint.Align.LEFT);paint.setTextSize(12);paint.setStyle(Paint.Style.FILL);
        float pad=9, w=paint.measureText(label);
        paint.setColor(0x99000000);c.drawRoundRect(new RectF(12,getHeight()-38,32+w,getHeight()-12),9,9,paint);
        paint.setColor(Color.WHITE);c.drawText(label,12+pad,getHeight()-21,paint);
    }

    private static int withAlpha(int color,int alpha){return (color&0x00ffffff)|((alpha&255)<<24);}
    private static int colorFor(int id) {
        if(id==0)return 0xfff7f7f2;
        int base=id>8?id-8:id;
        switch(base) {
            case 1:return 0xfff2aa0c;
            case 2:return 0xff1d50b4;
            case 3:return 0xfff20a18;
            case 4:return 0xff5d2aa4;
            case 5:return 0xfff36000;
            case 6:return 0xff0d8c3c;
            case 7:return 0xff6b1d12;
            case 8:return 0xff0a0a0d;
            default:return Color.WHITE;
        }
    }
}