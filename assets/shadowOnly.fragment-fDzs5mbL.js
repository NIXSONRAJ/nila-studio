import{n}from"./rolldown-runtime-3_BB9ymo.js";import{$r as t,Aa as e,Ah as r,Br as i,Fa as a,Gr as o,Hr as s,Jr as c,Ma as l,Na as u,Pa as d,Qr as f,Rr as p,Ur as m,Vr as h,Wr as g,Xr as _,Yr as v,Zr as y,_n as b,da as x,di as S,ei as C,fa as w,gn as T,ja as E,jh as D,lr as O,ti as k,ui as A,ur as j,zr as M}from"./index-BlD5iKAZ.js";var N,P,F,I;n((()=>{D(),O(),x(),a(),C(),f(),_(),c(),u(),A(),o(),E(),s(),i(),M(),b(),N=`shadowOnlyPixelShader`,P=`precision highp float;
#include<__decl__sceneFragment>
uniform float alpha;uniform vec3 shadowColor;
#define ADDITIONAL_FRAGMENT_DECLARATION
varying vec3 vPositionW;
#ifdef NORMAL
varying vec3 vNormalW;
#endif
#include<helperFunctions>
#include<__decl__lightFragment>[0..maxSimultaneousLights]
#include<lightsFragmentFunctions>
#include<shadowsFragmentFunctions>
#include<clipPlaneFragmentDeclaration>
#ifdef LOGARITHMICDEPTH
#extension GL_EXT_frag_depth : enable
#endif
#include<logDepthDeclaration>
#include<fogFragmentDeclaration>
#if defined(CLUSTLIGHT_BATCH) && CLUSTLIGHT_BATCH>0
varying float vViewDepth;
#endif
#define CUSTOM_FRAGMENT_DEFINITIONS
void main(void) {
#define CUSTOM_FRAGMENT_MAIN_BEGIN
#include<clipPlaneFragment>
vec3 viewDirectionW=normalize(vEyePosition.xyz-vPositionW);
#ifdef NORMAL
vec3 normalW=normalize(vNormalW);
#else
vec3 normalW=vec3(1.0,1.0,1.0);
#endif
vec3 diffuseBase=vec3(0.,0.,0.);lightingInfo info;float shadow=1.;float glossiness=0.;float aggShadow=0.;float numLights=0.;
#include<lightFragment>[0..1]
#define CUSTOM_FRAGMENT_BEFORE_LIGHT_COMPOSITION
vec4 color=vec4(shadowColor,(1.0-clamp(shadow,0.,1.))*alpha);
#include<logDepthFragment>
#include<fogFragment>
gl_FragColor=color;
#include<imageProcessingCompatibility>
#define CUSTOM_FRAGMENT_MAIN_END
}`,r.ShadersStore[N]||(r.ShadersStore[N]=P),F=[j,w,d,k,t,y,v,l,S,g,e,m,h,p,T];for(let n of F)r.IncludesShadersStore[n.name]||(r.IncludesShadersStore[n.name]=n.shader);I={name:N,shader:P}}))();export{I as shadowOnlyPixelShader};