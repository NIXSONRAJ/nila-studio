import{n}from"./rolldown-runtime-3_BB9ymo.js";import{$r as t,Ah as e,Cc as r,Da as i,Ea as a,Oa as o,Qr as s,Sc as c,ac as l,ai as u,cc as d,ci as f,di as p,ei as m,fi as h,gc as g,hc as _,ii as v,jh as y,ka as b,lc as x,li as S,oc as C,oi as w,pi as T,sc as E,si as D,ti as O,uc as k,ui as A,wc as j,xc as M}from"./index-BlD5iKAZ.js";var N,P,F,I;n((()=>{y(),j(),c(),_(),b(),A(),T(),m(),s(),x(),d(),C(),i(),v(),S(),w(),N=`normalVertexShader`,P=`precision highp float;attribute vec3 position;
#ifdef NORMAL
attribute vec3 normal;
#endif
#ifdef UV1
attribute vec2 uv;
#endif
#ifdef UV2
attribute vec2 uv2;
#endif
#ifdef VERTEXCOLOR
attribute vec4 color;
#endif
#include<bonesDeclaration>
#include<bakedVertexAnimationDeclaration>
#include<instancesDeclaration>
uniform mat4 view;uniform mat4 viewProjection;
#ifdef DIFFUSE
varying vec2 vDiffuseUV;uniform mat4 diffuseMatrix;uniform vec2 vDiffuseInfos;
#endif
#ifdef POINTSIZE
uniform float pointSize;
#endif
varying vec3 vPositionW;
#ifdef NORMAL
varying vec3 vNormalW;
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
#ifndef UV1
vec2 uv=vec2(0.,0.);
#endif
#ifndef UV2
vec2 uv2=vec2(0.,0.);
#endif
#ifdef DIFFUSE
if (vDiffuseInfos.x==0.)
{vDiffuseUV=vec2(diffuseMatrix*vec4(uv,1.0,0.0));}
else
{vDiffuseUV=vec2(diffuseMatrix*vec4(uv2,1.0,0.0));}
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
`,e.ShadersStore[N]||(e.ShadersStore[N]=P),F=[r,M,g,o,p,h,O,t,k,E,l,a,u,f,D];for(let n of F)e.IncludesShadersStore[n.name]||(e.IncludesShadersStore[n.name]=n.shader);I={name:N,shader:P}}))();export{I as normalVertexShader};