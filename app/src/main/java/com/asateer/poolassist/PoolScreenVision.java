package com.asateer.poolassist;

import java.util.ArrayList;
import java.util.List;

/**
 * Offline screen detector for the game's standard 8-ball palette.
 * It uses colour segmentation and connected components only; no frames leave the device.
 * The detector is deliberately conservative because stylised skins, glare and motion blur
 * can make screen-derived positions less exact than the game's hidden physics state.
 */
public final class PoolScreenVision {
    private static final int GRID_W = 501;       // one sample every two physics units
    private static final int GRID_H = 251;
    private static final int GRID_N = GRID_W * GRID_H;
    private static final int[] PALETTE = {
            0xfff2aa0c, 0xff1d50b4, 0xfff20a18, 0xff5d2aa4,
            0xfff36000, 0xff0d8c3c, 0xff6b1d12
    };

    public static final class Ball {
        public final int id;
        public final double x;
        public final double y;
        Ball(int id, double x, double y) { this.id=id; this.x=x; this.y=y; }
    }

    public static final class Result {
        public final List<Ball> balls = new ArrayList<>();
        public double dx = 1, dy = 0, power = 1;
        public boolean cueFound;
        public boolean aimFound;
        public int colouredComponents;
    }

    private static final class Component {
        int cls, minX=GRID_W, minY=GRID_H, maxX=-1, maxY=-1, count;
        double cx, cy;
    }

    public Result detect(int[] screen, int width, int height, PoolCalibration calibration) {
        Result result = new Result();
        if (screen == null || width < 2 || height < 2 || screen.length < width*height || calibration == null) return result;

        byte[] classes = new byte[GRID_N];
        float[] mapped=new float[2];
        for (int gy=0; gy<GRID_H; gy++) {
            double ty=gy*2.0;
            for (int gx=0; gx<GRID_W; gx++) {
                calibration.toScreen(gx*2.0,ty,mapped);
                int sx=Math.round(mapped[0]), sy=Math.round(mapped[1]);
                if (sx<0 || sy<0 || sx>=width || sy>=height) continue;
                classes[gy*GRID_W+gx]=(byte)classify(screen[sy*width+sx]);
            }
        }

        boolean[] visited = new boolean[GRID_N];
        int[] queue = new int[GRID_N];
        List<Component> coloured = new ArrayList<>();
        for (int cls=1; cls<=7; cls++) {
            collectComponents(classes,visited,queue,cls,coloured);
        }
        result.colouredComponents=coloured.size();

        for (Component c : coloured) {
            double bw=c.maxX-c.minX+1, bh=c.maxY-c.minY+1;
            double max=Math.max(bw,bh), min=Math.min(bw,bh);
            if (max<10 || max>25 || min<5 || min>24 || max/min>2.65 || c.count<24 || c.count>420) continue;
            double cx=(c.minX+c.maxX)/2.0, cy=(c.minY+c.maxY)/2.0;
            double ratio=classFraction(classes,c.cls,cx,cy,8.5);
            // A solid has colour across most of its visible sphere; a stripe has a narrower band.
            boolean stripe=ratio<0.48 || max/min>1.45;
            int id=c.cls+(stripe?8:0);
            addUnique(result.balls,new Ball(id,cx*2.0,cy*2.0),18.0);
        }

        // The cue ball is the largest near-circular white component not already explained by a stripe.
        List<Component> white = new ArrayList<>();
        collectComponents(classes,visited,queue,9,white);
        Component cue=null;
        double cueScore=-1;
        for(Component c:white) {
            double bw=c.maxX-c.minX+1, bh=c.maxY-c.minY+1;
            double max=Math.max(bw,bh), min=Math.min(bw,bh);
            if(max<12 || max>24 || min<10 || max/min>1.65 || c.count<55 || c.count>500) continue;
            double cx=(c.minX+c.maxX)/2.0, cy=(c.minY+c.maxY)/2.0;
            if(nearAny(result.balls,cx*2,cy*2,23)) continue;
            double ratio=classFraction(classes,9,cx,cy,8.5);
            if(ratio<0.52) continue;
            double score=c.count*(0.5+ratio);
            if(score>cueScore) { cueScore=score; cue=c; }
        }
        if(cue!=null) {
            double cx=(cue.minX+cue.maxX)/2.0, cy=(cue.minY+cue.maxY)/2.0;
            addUnique(result.balls,new Ball(0,cx*2.0,cy*2.0),18.0);
            result.cueFound=true;
            detectCueAxis(screen,width,height,calibration,cx*2.0,cy*2.0,result);
        }

        // The 8-ball is dark; reject large dark cloth patches and retain a compact round component.
        List<Component> dark = new ArrayList<>();
        collectComponents(classes,visited,queue,8,dark);
        Component eight=null;
        double eightScore=-1;
        for(Component c:dark) {
            double bw=c.maxX-c.minX+1,bh=c.maxY-c.minY+1;
            double max=Math.max(bw,bh),min=Math.min(bw,bh);
            if(max<11||max>24||min<10||max/min>1.55||c.count<48||c.count>480)continue;
            double cx=(c.minX+c.maxX)/2.0,cy=(c.minY+c.maxY)/2.0;
            if(nearAny(result.balls,cx*2,cy*2,23))continue;
            double ratio=classFraction(classes,8,cx,cy,8.5);
            if(ratio<0.45)continue;
            double score=c.count*(0.5+ratio);
            if(score>eightScore){eightScore=score;eight=c;}
        }
        if(eight!=null) {
            double cx=(eight.minX+eight.maxX)/2.0,cy=(eight.minY+eight.maxY)/2.0;
            addUnique(result.balls,new Ball(8,cx*2.0,cy*2.0),18.0);
        }

        java.util.Collections.sort(result.balls,(a,b)->Integer.compare(a.id,b.id));
        return result;
    }

    private static void collectComponents(byte[] classes, boolean[] visited, int[] queue,
                                          int target, List<Component> output) {
        for(int start=0;start<GRID_N;start++) {
            if(visited[start] || (classes[start]&0xff)!=target)continue;
            int head=0,tail=0;queue[tail++]=start;visited[start]=true;
            Component c=new Component();c.cls=target;
            long sx=0,sy=0;
            while(head<tail) {
                int at=queue[head++],x=at%GRID_W,y=at/GRID_W;
                c.count++;sx+=x;sy+=y;
                if(x<c.minX)c.minX=x;if(x>c.maxX)c.maxX=x;
                if(y<c.minY)c.minY=y;if(y>c.maxY)c.maxY=y;
                for(int oy=-1;oy<=1;oy++)for(int ox=-1;ox<=1;ox++){
                    if(ox==0&&oy==0)continue;
                    int nx=x+ox,ny=y+oy;
                    if(nx<0||ny<0||nx>=GRID_W||ny>=GRID_H)continue;
                    int ni=ny*GRID_W+nx;
                    if(!visited[ni]&&(classes[ni]&0xff)==target){
                        visited[ni]=true;queue[tail++]=ni;
                    }
                }
            }
            if(c.count>0){c.cx=(double)sx/c.count;c.cy=(double)sy/c.count;output.add(c);}
        }
    }

    private static double classFraction(byte[] classes,int target,double cx,double cy,double radius) {
        int matching=0,total=0;
        int minX=Math.max(0,(int)Math.floor(cx-radius)),maxX=Math.min(GRID_W-1,(int)Math.ceil(cx+radius));
        int minY=Math.max(0,(int)Math.floor(cy-radius)),maxY=Math.min(GRID_H-1,(int)Math.ceil(cy+radius));
        double r2=radius*radius;
        for(int y=minY;y<=maxY;y++)for(int x=minX;x<=maxX;x++){
            double dx=x-cx,dy=y-cy;if(dx*dx+dy*dy>r2)continue;
            total++;if((classes[y*GRID_W+x]&0xff)==target)matching++;
        }
        return total==0?0:(double)matching/total;
    }

    private static int classify(int argb) {
        int r=(argb>>16)&255,g=(argb>>8)&255,b=argb&255;
        int hi=Math.max(r,Math.max(g,b)),lo=Math.min(r,Math.min(g,b));
        double sat=hi==0?0:(double)(hi-lo)/hi, value=hi/255.0;
        if(value<0.115 && sat<0.72)return 8;
        if(value>0.73 && sat<0.22)return 9;
        if(sat<0.28 || value<0.12)return 0;

        double sum=(double)r+g+b;
        double nr=r/sum,ng=g/sum,nb=b/sum;
        int best=0;double bestD=Double.MAX_VALUE;
        for(int i=0;i<PALETTE.length;i++){
            int pr=(PALETTE[i]>>16)&255,pg=(PALETTE[i]>>8)&255,pb=PALETTE[i]&255;
            double ps=(double)pr+pg+pb;
            double dr=nr-pr/ps,dg=ng-pg/ps,db=nb-pb/ps;
            double d=dr*dr+dg*dg+db*db;
            if(d<bestD){bestD=d;best=i+1;}
        }
        return bestD<0.035?best:0;
    }

    private static void addUnique(List<Ball> balls,Ball next,double distance) {
        for(int i=0;i<balls.size();i++){
            Ball old=balls.get(i);
            if(old.id==next.id){
                if(Math.hypot(old.x-next.x,old.y-next.y)<distance)balls.set(i,next);
                return;
            }
        }
        balls.add(next);
    }

    private static boolean nearAny(List<Ball> balls,double x,double y,double radius) {
        for(Ball b:balls)if(Math.hypot(b.x-x,b.y-y)<radius)return true;
        return false;
    }

    private static void detectCueAxis(int[] screen,int width,int height,PoolCalibration cal,
                                      double cueX,double cueY,Result result) {
        int bestRun=0,bestStart=0;double bestAngle=0;
        float[] mapped=new float[2];
        for(int degrees=0;degrees<360;degrees+=2) {
            double a=Math.toRadians(degrees),ux=Math.cos(a),uy=Math.sin(a);
            int run=0,runStart=0,longest=0,longestStart=0;
            for(int radius=22;radius<=390;radius+=3) {
                cal.toScreen(cueX+ux*radius,cueY+uy*radius,mapped);
                int cx=Math.round(mapped[0]),cy=Math.round(mapped[1]);
                boolean shaft=false;
                if(cx>=0&&cy>=0&&cx<width&&cy<height) {
                    int center=screen[cy*width+cx];
                    shaft=isCueShaft(center);
                    cal.toScreen(cueX+ux*radius-uy*10,cueY+uy*radius+ux*10,mapped);
                    int lx=Math.round(mapped[0]),ly=Math.round(mapped[1]);
                    cal.toScreen(cueX+ux*radius+uy*10,cueY+uy*radius-ux*10,mapped);
                    int rx=Math.round(mapped[0]),ry=Math.round(mapped[1]);
                    if(!shaft&&lx>=0&&ly>=0&&rx>=0&&ry>=0&&lx<width&&rx<width&&ly<height&&ry<height) {
                        int left=screen[ly*width+lx],right=screen[ry*width+rx];
                        // Also accept a thin custom-colour shaft by its local contrast against felt.
                        shaft=rgbDistance(center,left)>48&&rgbDistance(center,right)>48
                                &&rgbDistance(left,right)<110;
                    }
                }
                if(shaft){if(run==0)runStart=radius;run++;if(run>longest){longest=run;longestStart=runStart;}}
                else run=0;
            }
            if(longest>bestRun){bestRun=longest;bestStart=longestStart;bestAngle=a;}
        }
        // Require a visible cue segment; otherwise don't fabricate an aim direction.
        if(bestRun<18)return;
        result.aimFound=true;
        result.dx=-Math.cos(bestAngle);
        result.dy=-Math.sin(bestAngle);
        // No visible pull means full-strength preview, matching the prior mod's idle default.
        result.power=bestStart>32?clamp((bestStart-22.0)/90.0,0.1,1.0):1.0;
    }

    private static int rgbDistance(int a,int b) {
        int dr=((a>>16)&255)-((b>>16)&255),dg=((a>>8)&255)-((b>>8)&255),db=(a&255)-(b&255);
        return (int)Math.sqrt(dr*dr+dg*dg+db*db);
    }

    private static boolean isCueShaft(int argb) {
        int r=(argb>>16)&255,g=(argb>>8)&255,b=argb&255;
        int hi=Math.max(r,Math.max(g,b)),lo=Math.min(r,Math.min(g,b));
        if(hi<48||hi>250)return false;
        // The reference cue has a warm wood shaft; requiring red > green > blue avoids felt/rails.
        return r>g*1.08 && g>b*1.04 && r-b>28 && (hi-lo)>22;
    }

    private static double clamp(double v,double lo,double hi){return Math.max(lo,Math.min(hi,v));}
}