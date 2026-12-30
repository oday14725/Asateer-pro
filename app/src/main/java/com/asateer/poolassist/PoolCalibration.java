package com.asateer.poolassist;

import android.graphics.PointF;
import java.util.List;

/** Maps the four manually selected cloth corners to the physics engine's 1000x500 table. */
public final class PoolCalibration {
    private final double[] forward;
    private final double[] inverse;
    private final PointF[] corners;

    private PoolCalibration(PointF[] points, double[] h) {
        corners = new PointF[4];
        for (int i = 0; i < 4; i++) corners[i] = new PointF(points[i].x, points[i].y);
        forward = h;
        inverse = invert(h);
    }

    public static PoolCalibration create(List<PointF> points) {
        if (points == null || points.size() != 4) return null;
        PointF[] p = points.toArray(new PointF[4]);
        for (PointF q : p) {
            if (q == null || !Float.isFinite(q.x) || !Float.isFinite(q.y)) return null;
        }
        // In portrait games the long side runs vertically. Rotate the mapping basis
        // so the C++ engine's 1000-unit axis always follows the cloth's long side.
        if (distance(p[0], p[3]) > distance(p[0], p[1])) {
            PointF swap=p[1]; p[1]=p[3]; p[3]=swap;
        }
        double area = polygonArea(p);
        if (Math.abs(area) < 1000 || !isConvex(p)) return null;
        double[] h = solve(p);
        return h == null ? null : new PoolCalibration(p, h);
    }

    public static PoolCalibration parse(String value) {
        if (value == null) return null;
        String[] parts = value.split(",");
        if (parts.length != 8) return null;
        java.util.ArrayList<PointF> p = new java.util.ArrayList<>(4);
        try {
            for (int i = 0; i < 8; i += 2) {
                p.add(new PointF(Float.parseFloat(parts[i]), Float.parseFloat(parts[i + 1])));
            }
        } catch (RuntimeException e) {
            return null;
        }
        return create(p);
    }

    public String serialize() {
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < corners.length; i++) {
            if (i > 0) out.append(',');
            out.append(corners[i].x).append(',').append(corners[i].y);
        }
        return out.toString();
    }

    public PointF toScreen(double tableX, double tableY) {
        return map(forward, tableX, tableY);
    }

    /** Allocation-free mapping for the per-pixel local detector. */
    public void toScreen(double tableX,double tableY,float[] out) {
        if(out==null||out.length<2)throw new IllegalArgumentException("out must contain x and y");
        double d=forward[6]*tableX+forward[7]*tableY+1.0;
        if(Math.abs(d)<1e-10){out[0]=Float.NaN;out[1]=Float.NaN;return;}
        out[0]=(float)((forward[0]*tableX+forward[1]*tableY+forward[2])/d);
        out[1]=(float)((forward[3]*tableX+forward[4]*tableY+forward[5])/d);
    }

    public PointF toTable(double screenX, double screenY) {
        return map(inverse, screenX, screenY);
    }

    public PointF[] getCorners() {
        PointF[] copy = new PointF[4];
        for (int i = 0; i < 4; i++) copy[i] = new PointF(corners[i].x, corners[i].y);
        return copy;
    }

    private static PointF map(double[] h, double x, double y) {
        double d = h[6] * x + h[7] * y + (h.length > 8 ? h[8] : 1.0);
        if (Math.abs(d) < 1e-10) return new PointF(Float.NaN, Float.NaN);
        return new PointF((float)((h[0] * x + h[1] * y + h[2]) / d),
                (float)((h[3] * x + h[4] * y + h[5]) / d));
    }

    private static double[] solve(PointF[] p) {
        double[][] a = new double[8][9];
        double[][] src = {{0,0},{1000,0},{1000,500},{0,500}};
        for (int i = 0; i < 4; i++) {
            double u = src[i][0], v = src[i][1], x = p[i].x, y = p[i].y;
            int r = i * 2;
            a[r][0]=u; a[r][1]=v; a[r][2]=1; a[r][6]=-u*x; a[r][7]=-v*x; a[r][8]=x;
            a[r+1][3]=u; a[r+1][4]=v; a[r+1][5]=1; a[r+1][6]=-u*y; a[r+1][7]=-v*y; a[r+1][8]=y;
        }
        for (int c = 0; c < 8; c++) {
            int pivot = c;
            for (int r = c + 1; r < 8; r++) if (Math.abs(a[r][c]) > Math.abs(a[pivot][c])) pivot = r;
            if (Math.abs(a[pivot][c]) < 1e-10) return null;
            double[] swap = a[c]; a[c] = a[pivot]; a[pivot] = swap;
            double div = a[c][c];
            for (int k = c; k < 9; k++) a[c][k] /= div;
            for (int r = 0; r < 8; r++) {
                if (r == c) continue;
                double f = a[r][c];
                for (int k = c; k < 9; k++) a[r][k] -= f * a[c][k];
            }
        }
        double[] h = new double[8];
        for (int i = 0; i < 8; i++) h[i] = a[i][8];
        return h;
    }

    private static double[] invert(double[] h) {
        double a=h[0], b=h[1], c=h[2], d=h[3], e=h[4], f=h[5], g=h[6], k=h[7], i=1;
        double A=e*i-f*k, B=c*k-b*i, C=b*f-c*e;
        double D=f*g-d*i, E=a*i-c*g, F=c*d-a*f;
        double G=d*k-e*g, H=b*g-a*k, I=a*e-b*d;
        double det=a*A+b*D+c*G;
        if (Math.abs(det) < 1e-12) throw new IllegalArgumentException("Invalid table calibration");
        return new double[]{A/det,B/det,C/det,D/det,E/det,F/det,G/det,H/det,I/det};
    }

    private static double distance(PointF a,PointF b) {
        return Math.hypot((double)a.x-b.x,(double)a.y-b.y);
    }

    private static boolean isConvex(PointF[] p) {
        double sign=0;
        for(int i=0;i<4;i++) {
            PointF a=p[i],b=p[(i+1)%4],c=p[(i+2)%4];
            double cross=((double)b.x-a.x)*(c.y-b.y)-((double)b.y-a.y)*(c.x-b.x);
            if(Math.abs(cross)<1e-3)return false;
            if(sign==0)sign=Math.signum(cross);
            else if(Math.signum(cross)!=sign)return false;
        }
        return true;
    }

    private static double polygonArea(PointF[] p) {
        double area=0;
        for (int i=0;i<4;i++) {
            PointF a=p[i], b=p[(i+1)%4];
            area += (double)a.x*b.y-(double)b.x*a.y;
        }
        return area/2.0;
    }
}