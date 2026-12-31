import{n}from"./rolldown-runtime-3_BB9ymo.js";import{$s as t,Ah as e,Bi as r,Bs as i,Fi as a,Hi as o,Hs as s,Ii as c,Js as l,Li as u,Ls as d,Mi as f,Ni as p,Pi as m,Ri as h,Rs as g,Ui as _,Vi as v,Vs as y,ba as b,ec as x,es as S,jh as C,nc as w,qs as T,tc as E,ts as D,va as O,vn as k,xa as A,ya as j,yn as M,zi as N,zs as P}from"./index-BlD5iKAZ.js";var F,I,L,R;n((()=>{C(),w(),x(),T(),S(),A(),h(),_(),k(),r(),y(),i(),g(),j(),f(),u(),m(),F=`shadowOnlyVertexShader`,I=`attribute position: vec3f;
#ifdef NORMAL
attribute normal: vec3f;
#endif
#include<bonesDeclaration>
#include<bakedVertexAnimationDeclaration>
#include<instancesDeclaration>
#include<sceneUboDeclaration>
#ifdef POINTSIZE
uniform pointSize: f32;
#endif
varying vPositionW: vec3f;
#ifdef NORMAL
varying vNormalW: vec3f;
#endif
#ifdef VERTEXCOLOR
varying vColor: vec4f;
#endif
#include<clipPlaneVertexDeclaration>
#include<logDepthDeclaration>
#include<fogVertexDeclaration>
#include<__decl__lightVxFragment>[0..maxSimultaneousLights]
#if defined(CLUSTLIGHT_BATCH) && CLUSTLIGHT_BATCH>0
varying vViewDepth: f32;
#endif
#define CUSTOM_VERTEX_DEFINITIONS
@vertex
fn main(input : VertexInputs)->FragmentInputs {
#define CUSTOM_VERTEX_MAIN_BEGIN
#include<instancesVertex>
#include<bonesVertex>
#include<bakedVertexAnimation>
var worldPos: vec4f=finalWorld* vec4f(vertexInputs.position,1.0);vertexOutputs.position=scene.viewProjection*worldPos;vertexOutputs.vPositionW= worldPos.xyz;
#ifdef NORMAL
vertexOutputs.vNormalW=normalize(( finalWorld* vec4f(vertexInputs.normal,0.0)).xyz);
#endif
#include<clipPlaneVertex>
#include<logDepthVertex>
#include<fogVertex>
#include<shadowsVertex>[0..maxSimultaneousLights]
#define CUSTOM_VERTEX_MAIN_END
}
`,e.ShadersStoreWGSL[F]||(e.ShadersStoreWGSL[F]=I),L=[E,t,l,D,b,N,o,M,v,s,P,d,O,p,c,a];for(let n of L)e.IncludesShadersStoreWGSL[n.name]||(e.IncludesShadersStoreWGSL[n.name]=n.shader);R={name:F,shader:I}}))();export{R as shadowOnlyVertexShaderWGSL};