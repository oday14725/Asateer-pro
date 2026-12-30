#include "pool_engine.h"
#include <iostream>
#include <cstdlib>
int main(int argc,char** argv){double dx=argc>1?std::atof(argv[1]):1.0,dy=argc>2?std::atof(argv[2]):0.0,power=argc>3?std::atof(argv[3]):0.5,sx=argc>4?std::atof(argv[4]):0.0,sy=argc>5?std::atof(argv[5]):0.0;std::vector<asateer::Ball> b;b.push_back({0,250,250,0,0,false});for(int i=1;i<=15;i++){int row=0;while((row+1)*(row+2)/2<i)row++;int idx=i-row*(row+1)/2;double d=34.05,stepX=d*0.8660254037844386;b.push_back({i,730+row*stepX,250+(idx-row/2.0)*d,0,0,false});}auto p=asateer::predict(b,dx,dy,power,sx,sy);std::cout<<asateer::toJson(p)<<"\n";}
