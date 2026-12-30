#include "pool_engine.h"
#include <algorithm>
#include <cmath>
#include <sstream>
#include <iomanip>
#include <limits>

namespace asateer {
namespace {
constexpr double W=1000,H=500,R=17,DT=1.0/480.0;
constexpr double ROLL_DECEL=36,LINEAR_DAMP=0.22,STOP=3;
constexpr double BALL_REST=0.95,CUSHION_REST=0.80,MAX_SPEED=2150;
constexpr double C=52,S=33,J=28;
struct Pocket {double x,y,r;};
const Pocket POCKETS[6]={{-8,-8,30},{W/2,-19,26},{W+8,-8,30},{-8,H+8,30},{W/2,H+19,26},{W+8,H+8,30}};
struct Seg {double x1,y1,ex,ey,len2;};
const std::vector<std::vector<Point>> RAILS={
 {{C-J,-J},{C,0},{W/2-S,0},{W/2-S+7,-J}},
 {{W/2+S-7,-J},{W/2+S,0},{W-C,0},{W-C+J,-J}},
 {{C-J,H+J},{C,H},{W/2-S,H},{W/2-S+7,H+J}},
 {{W/2+S-7,H+J},{W/2+S,H},{W-C,H},{W-C+J,H+J}},
 {{-J,C-J},{0,C},{0,H-C},{-J,H-C+J}},
 {{W+J,C-J},{W,C},{W,H-C},{W+J,H-C+J}}
};
std::vector<Seg> makeSegs(){std::vector<Seg> out;for(const auto& poly:RAILS)for(size_t i=0;i+1<poly.size();++i){double ex=poly[i+1].x-poly[i].x,ey=poly[i+1].y-poly[i].y;out.push_back({poly[i].x,poly[i].y,ex,ey,ex*ex+ey*ey});}return out;}
const std::vector<Seg> SEGS=makeSegs();
struct Sim {
 std::vector<Ball> balls; std::vector<PocketEvent> pockets; int firstHit=-1; bool railAfterHit=false,atRest=true; int steps=0; double spinX=0,spinY=0;
 explicit Sim(const std::vector<Ball>& b):balls(b){}
 void strike(double dx,double dy,double power,double sx,double sy){double l=std::sqrt(dx*dx+dy*dy);if(l==0)l=1;power=std::min(1.0,std::max(0.02,power));double sp=MAX_SPEED*power*(0.78+0.22*std::min(1.0,power/0.25));auto it=std::find_if(balls.begin(),balls.end(),[](const Ball& b){return b.id==0;});if(it==balls.end())return;it->vx=dx/l*sp;it->vy=dy/l*sp;spinX=std::max(-1.0,std::min(1.0,sx));spinY=std::max(-1.0,std::min(1.0,sy));atRest=false;}
 void step(){
  for(auto& b:balls){if(b.in)continue;double s2=b.vx*b.vx+b.vy*b.vy;if(s2==0)continue;double s=std::sqrt(s2);double ns=s-(ROLL_DECEL+s*LINEAR_DAMP)*DT;if(ns<STOP)ns=0;double f=ns/s;b.vx*=f;b.vy*=f;b.x+=b.vx*DT;b.y+=b.vy*DT;}
  spinY*=0.9988;spinX*=0.9994;
  for(size_t i=0;i<balls.size();++i){Ball& a=balls[i];if(a.in)continue;for(size_t j=i+1;j<balls.size();++j){Ball& b=balls[j];if(b.in)continue;double dx=b.x-a.x,dy=b.y-a.y,d2=dx*dx+dy*dy,m=2*R;if(d2>=m*m||d2==0)continue;double d=std::sqrt(d2),nx=dx/d,ny=dy/d,ov=(m-d)/2;a.x-=nx*ov;a.y-=ny*ov;b.x+=nx*ov;b.y+=ny*ov;double rv=(a.vx-b.vx)*nx+(a.vy-b.vy)*ny;if(rv<=0)continue;Ball* cue=a.id==0?&a:(b.id==0?&b:nullptr);double pvx=0,pvy=0,pv=0;if(cue){pv=std::sqrt(cue->vx*cue->vx+cue->vy*cue->vy);pvx=pv?cue->vx/pv:0;pvy=pv?cue->vy/pv:0;}double imp=rv*(1+BALL_REST)/2;a.vx-=imp*nx;a.vy-=imp*ny;b.vx+=imp*nx;b.vy+=imp*ny;if(cue){if(firstHit==-1)firstHit=cue==&a?b.id:a.id;if(spinY!=0){double k=spinY*rv*0.62;cue->vx+=pvx*k;cue->vy+=pvy*k;spinY*=0.25;}}}}
  for(auto& b:balls){if(b.in)continue;for(const auto& s:SEGS){double t=((b.x-s.x1)*s.ex+(b.y-s.y1)*s.ey)/s.len2;t=t<0?0:(t>1?1:t);double px=s.x1+s.ex*t,py=s.y1+s.ey*t,dx=b.x-px,dy=b.y-py,d2=dx*dx+dy*dy;if(d2>=R*R||d2==0)continue;double d=std::sqrt(d2),nx=dx/d,ny=dy/d;b.x=px+nx*R;b.y=py+ny*R;double vn=b.vx*nx+b.vy*ny;if(vn>=0)continue;double tx=-ny,ty=nx,vt=b.vx*tx+b.vy*ty;if(b.id==0&&spinX!=0){double sp=std::sqrt(b.vx*b.vx+b.vy*b.vy),rx=-b.vy/sp,ry=b.vx/sp;vt+=spinX*(-vn)*0.4*(rx*tx+ry*ty);spinX*=0.5;}b.vx=-vn*CUSHION_REST*nx+vt*0.985*tx;b.vy=-vn*CUSHION_REST*ny+vt*0.985*ty;if(firstHit!=-1)railAfterHit=true;}
   for(int p=0;p<6;++p){const auto& q=POCKETS[p];double dx=b.x-q.x,dy=b.y-q.y;if(dx*dx+dy*dy<q.r*q.r||b.x < -45||b.x>W+45||b.y < -45||b.y>H+45){pockets.push_back({b.id,p,b.x,b.y});b.in=true;b.vx=b.vy=0;b.pocket=p;break;}}
  }
  ++steps;bool moving=false;for(const auto& b:balls)if(!b.in&&(b.vx||b.vy)){moving=true;break;}atRest=!moving||steps>480*40;
 }
};
void num(std::ostringstream& o,double v){if(std::isfinite(v))o<<std::setprecision(15)<<v;else o<<"null";}
}
Prediction predict(const std::vector<Ball>& input,double dx,double dy,double power,double sx,double sy){
 Prediction out;out.power=std::max(0.1,std::min(1.0,power));std::vector<Ball> start=input;auto white=std::find_if(start.begin(),start.end(),[](const Ball& b){return b.id==0;});if(white==start.end())return out;white->vx=white->vy=0;white->in=false;
 Sim sim(start);sim.strike(dx,dy,out.power,sx,sy);
 for(const auto& b:start)out.paths.push_back({b.id,{{b.x,b.y}}});
 std::vector<Point> last;for(const auto& b:start)last.push_back({b.x,b.y});
 const int maxSteps=480*40+2;size_t pocketIndex=0;
 for(int step=0;step<maxSteps&&!sim.atRest;++step){sim.step();
  while(pocketIndex<sim.pockets.size()){const auto& ev=sim.pockets[pocketIndex++];auto bit=std::find_if(sim.balls.begin(),sim.balls.end(),[&](const Ball& b){return b.id==ev.id;});if(bit!=sim.balls.end()){auto pi=std::find_if(out.paths.begin(),out.paths.end(),[&](const Path& p){return p.id==ev.id;});if(pi!=out.paths.end()){size_t idx=static_cast<size_t>(pi-out.paths.begin());Point prev=last[idx];if(std::hypot(prev.x-bit->x,prev.y-bit->y)>0.05){pi->points.push_back({bit->x,bit->y});last[idx]={bit->x,bit->y};}}}}
  if(sim.firstHit!=-1&&out.firstHit==-1){auto it=std::find_if(sim.balls.begin(),sim.balls.end(),[&](const Ball& b){return b.id==sim.firstHit;});if(it!=sim.balls.end()){out.firstHit=sim.firstHit;out.firstHitX=it->x;out.firstHitY=it->y;}}
  if(step%10==0||sim.atRest){for(const auto& b:sim.balls){if(b.in)continue;auto pi=std::find_if(out.paths.begin(),out.paths.end(),[&](const Path& p){return p.id==b.id;});if(pi==out.paths.end())continue;Point& prev=last[static_cast<size_t>(pi-out.paths.begin())];double d2=(b.x-prev.x)*(b.x-prev.x)+(b.y-prev.y)*(b.y-prev.y);double threshold=sim.atRest?0.25:5.5;if(d2>threshold){pi->points.push_back({b.x,b.y});prev={b.x,b.y};}}}
 }
 out.finalBalls.reserve(sim.balls.size());for(const auto& b:sim.balls)if(!b.in)out.finalBalls.push_back(b);out.pockets=sim.pockets;out.railAfterHit=sim.railAfterHit;out.steps=sim.steps;return out;
}
std::string toJson(const Prediction& p){std::ostringstream o;o<<"{\"paths\":[";for(size_t i=0;i<p.paths.size();++i){if(i)o<<',';const auto& path=p.paths[i];o<<"{\"id\":"<<path.id<<",\"points\":[";for(size_t j=0;j<path.points.size();++j){if(j)o<<',';o<<"{\"x\":";num(o,path.points[j].x);o<<",\"y\":";num(o,path.points[j].y);o<<'}';}o<<"]}";}o<<"],\"finalBalls\":[";for(size_t i=0;i<p.finalBalls.size();++i){if(i)o<<',';const auto& b=p.finalBalls[i];o<<"{\"id\":"<<b.id<<",\"x\":";num(o,b.x);o<<",\"y\":";num(o,b.y);o<<'}';}o<<"],\"pockets\":[";for(size_t i=0;i<p.pockets.size();++i){if(i)o<<',';const auto& b=p.pockets[i];o<<"{\"id\":"<<b.id<<",\"pocket\":"<<b.p<<",\"x\":";num(o,b.x);o<<",\"y\":";num(o,b.y);o<<'}';}o<<"],\"firstHit\":";if(p.firstHit<0)o<<"null";else{o<<"{\"id\":"<<p.firstHit<<",\"x\":";num(o,p.firstHitX);o<<",\"y\":";num(o,p.firstHitY);o<<'}';}o<<",\"railAfterHit\":"<<(p.railAfterHit?"true":"false")<<",\"power\":";num(o,p.power);o<<",\"steps\":"<<p.steps<<",\"engineVersion\":\"bl-real-20261206-1-native\"}";return o.str();}
}
