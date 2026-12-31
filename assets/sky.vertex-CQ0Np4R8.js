import{n}from"./rolldown-runtime-3_BB9ymo.js";import{Ah as t,Da as e,Ea as r,Oa as i,ai as a,ci as o,di as s,fi as c,ii as l,jh as u,ka as d,li as f,pi as p,ui as m}from"./index-BlD5iKAZ.js";var h,g,_,v;n((()=>{u(),m(),d(),p(),e(),l(),f(),h=`skyVertexShader`,g=`precision highp float;attribute vec3 position;
#ifdef VERTEXCOLOR
attribute vec4 color;
#endif
uniform mat4 world;uniform mat4 view;uniform mat4 viewProjection;
#ifdef POINTSIZE
uniform float pointSize;
#endif
varying vec3 vPositionW;
#ifdef VERTEXCOLOR
varying vec4 vColor;
#endif
#include<logDepthDeclaration>
#include<clipPlaneVertexDeclaration>
#include<fogVertexDeclaration>
#define CUSTOM_VERTEX_DEFINITIONS
void main(void) {
#define CUSTOM_VERTEX_MAIN_BEGIN
gl_Position=viewProjection*world*vec4(position,1.0);vec4 worldPos=world*vec4(position,1.0);vPositionW=vec3(worldPos);
#include<clipPlaneVertex>
#include<logDepthVertex>
#include<fogVertex>
#ifdef VERTEXCOLOR
vColor=color;
#endif
#if defined(POINTSIZE) && !defined(WEBGPU)
gl_PointSize=pointSize;
#endif
#define CUSTOM_VERTEX_MAIN_END
}
`,t.ShadersStore[h]||(t.ShadersStore[h]=g),_=[s,i,c,r,a,o];for(let n of _)t.IncludesShadersStore[n.name]||(t.IncludesShadersStore[n.name]=n.shader);v={name:h,shader:g}}))();export{v as skyVertexShader};