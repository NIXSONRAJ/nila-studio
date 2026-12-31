import{n}from"./rolldown-runtime-3_BB9ymo.js";import{Ah as t,Hi as e,Ii as r,Li as i,Mi as a,Ni as o,Ri as s,Ui as c,ba as l,jh as u,va as d,xa as f,ya as p,zi as m}from"./index-BlD5iKAZ.js";var h,g,_,v;n((()=>{u(),s(),f(),c(),p(),a(),i(),h=`skyVertexShader`,g=`attribute position: vec3f;
#ifdef VERTEXCOLOR
attribute color: vec4f;
#endif
uniform world: mat4x4f;uniform view: mat4x4f;uniform viewProjection: mat4x4f;
#ifdef POINTSIZE
uniform pointSize: f32;
#endif
varying vPositionW: vec3f;
#ifdef VERTEXCOLOR
varying vColor: vec4f;
#endif
#include<logDepthDeclaration>
#include<clipPlaneVertexDeclaration>
#include<fogVertexDeclaration>
#define CUSTOM_VERTEX_DEFINITIONS
@vertex
fn main(input : VertexInputs)->FragmentInputs {
#define CUSTOM_VERTEX_MAIN_BEGIN
vertexOutputs.position=uniforms.viewProjection*uniforms.world* vec4f(vertexInputs.position,1.0);var worldPos: vec4f=uniforms.world* vec4f(vertexInputs.position,1.0);vertexOutputs.vPositionW= worldPos.xyz;
#include<clipPlaneVertex>
#include<logDepthVertex>
#include<fogVertex>
#ifdef VERTEXCOLOR
vertexOutputs.vColor=vertexInputs.color;
#endif
#define CUSTOM_VERTEX_MAIN_END
}
`,t.ShadersStoreWGSL[h]||(t.ShadersStoreWGSL[h]=g),_=[m,l,e,d,o,r];for(let n of _)t.IncludesShadersStoreWGSL[n.name]||(t.IncludesShadersStoreWGSL[n.name]=n.shader);v={name:h,shader:g}}))();export{v as skyVertexShaderWGSL};