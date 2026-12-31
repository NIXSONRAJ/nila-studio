import{n}from"./rolldown-runtime-3_BB9ymo.js";import{$r as t,Ah as e,Cc as r,Da as i,Ea as a,Oa as o,Qr as s,Sc as c,ac as l,ai as u,cc as d,ci as f,da as p,di as m,ei as h,fa as g,fi as _,ga as v,gc as y,ha as b,hc as x,ii as S,jh as C,ka as w,lc as T,li as E,oc as D,oi as O,pi as k,sc as A,si as j,ti as M,uc as N,ui as P,wc as F,xc as I}from"./index-BlD5iKAZ.js";var L,R,z,B;n((()=>{C(),F(),c(),x(),b(),p(),w(),P(),k(),h(),s(),T(),d(),D(),i(),S(),E(),O(),L=`shadowOnlyVertexShader`,R=`precision highp float;attribute vec3 position;
#ifdef NORMAL
attribute vec3 normal;
#endif
#include<bonesDeclaration>
#include<bakedVertexAnimationDeclaration>
#include<instancesDeclaration>
#include<__decl__sceneVertex>
#ifdef POINTSIZE
uniform float pointSize;
#endif
varying vec3 vPositionW;
#ifdef NORMAL
varying vec3 vNormalW;
#endif
#ifdef VERTEXCOLOR
varying vec4 vColor;
#endif
#include<clipPlaneVertexDeclaration>
#include<logDepthDeclaration>
#include<fogVertexDeclaration>
#include<__decl__lightFragment>[0..maxSimultaneousLights]
#if defined(CLUSTLIGHT_BATCH) && CLUSTLIGHT_BATCH>0
varying float vViewDepth;
#endif
#define CUSTOM_VERTEX_DEFINITIONS
void main(void) {
#define CUSTOM_VERTEX_MAIN_BEGIN
#include<instancesVertex>
#include<bonesVertex>
#include<bakedVertexAnimation>
vec4 worldPos=finalWorld*vec4(position,1.0);gl_Position=viewProjection*worldPos;vPositionW=vec3(worldPos);
#ifdef NORMAL
vNormalW=normalize(vec3(finalWorld*vec4(normal,0.0)));
#endif
#include<clipPlaneVertex>
#include<logDepthVertex>
#include<fogVertex>
#include<shadowsVertex>[0..maxSimultaneousLights]
#if defined(POINTSIZE) && !defined(WEBGPU)
gl_PointSize=pointSize;
#endif
#define CUSTOM_VERTEX_MAIN_END
}
`,e.ShadersStore[L]||(e.ShadersStore[L]=R),z=[r,I,y,v,g,o,m,_,M,t,N,A,l,a,u,f,j];for(let n of z)e.IncludesShadersStore[n.name]||(e.IncludesShadersStore[n.name]=n.shader);B={name:L,shader:R}}))();export{B as shadowOnlyVertexShader};