#pragma once
#include <vector>
#include <string>

namespace asateer {
struct Ball { int id; double x,y,vx,vy; bool in; int pocket=-1; };
struct Point { double x,y; };
struct Path { int id; std::vector<Point> points; };
struct PocketEvent { int id,p; double x,y; };
struct Prediction {
  std::vector<Path> paths;
  std::vector<Ball> finalBalls;
  std::vector<PocketEvent> pockets;
  int firstHit=-1;
  double firstHitX=0, firstHitY=0;
  bool railAfterHit=false;
  int steps=0;
  double power=0;
};
Prediction predict(const std::vector<Ball>& balls, double dirX,double dirY,double power,double spinX,double spinY);
std::string toJson(const Prediction& p);
}
