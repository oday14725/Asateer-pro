#include <jni.h>
#include "pool_engine.h"
#include <vector>
#include <string>

extern "C" JNIEXPORT jstring JNICALL
Java_com_asateer_poolassist_NativePoolEngine_predictNative(JNIEnv* env,jclass,jdoubleArray data,jdouble dx,jdouble dy,jdouble power,jdouble sx,jdouble sy){
 if(!data)return env->NewStringUTF("{\"error\":\"missing ball data\"}");
 const jsize n=env->GetArrayLength(data);if(n%6!=0||n<6)return env->NewStringUTF("{\"error\":\"invalid ball data; expected six values per ball\"}");
 std::vector<jdouble> raw(static_cast<size_t>(n));env->GetDoubleArrayRegion(data,0,n,raw.data());
 std::vector<asateer::Ball> balls;balls.reserve(static_cast<size_t>(n/6));
 for(jsize i=0;i<n;i+=6){asateer::Ball b{};b.id=static_cast<int>(raw[i]);b.x=raw[i+1];b.y=raw[i+2];b.vx=raw[i+3];b.vy=raw[i+4];b.in=raw[i+5]!=0;balls.push_back(b);}
 auto result=asateer::predict(balls,dx,dy,power,sx,sy);std::string json=asateer::toJson(result);return env->NewStringUTF(json.c_str());
}
