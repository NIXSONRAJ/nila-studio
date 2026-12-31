import{n}from"./rolldown-runtime-3_BB9ymo.js";import{Ah as t,Ca as e,Di as r,Ei as i,Oi as a,Ri as o,Sa as s,Ta as c,Ti as l,_i as u,as as d,bi as f,es as p,gi as m,hi as h,is as g,jh as _,ki as v,mi as y,ts as b,vi as x,wa as S,wi as C,xi as w,yi as T,zi as E}from"./index-BlD5iKAZ.js";var D,O,k,A;n((()=>{_(),p(),d(),a(),i(),C(),c(),o(),w(),e(),x(),m(),h(),D=`shadowOnlyPixelShader`,O=`#include<sceneUboDeclaration>
uniform alpha: f32;uniform shadowColor: vec3f;
#define ADDITIONAL_UBO_DECLARATION
varying vPositionW: vec3f;
#ifdef NORMAL
varying vNormalW: vec3f;
#endif
#include<helperFunctions>
#include<lightUboDeclaration>[0..maxSimultaneousLights]
#include<lightsFragmentFunctions>
#include<shadowsFragmentFunctions>
#include<clipPlaneFragmentDeclaration>
#include<logDepthDeclaration>
#include<fogFragmentDeclaration>
#if defined(CLUSTLIGHT_BATCH) && CLUSTLIGHT_BATCH>0
varying vViewDepth: f32;
#endif
#define CUSTOM_FRAGMENT_DEFINITIONS
@fragment
fn main(input: FragmentInputs)->FragmentOutputs {
#define CUSTOM_FRAGMENT_MAIN_BEGIN
#include<clipPlaneFragment>
var viewDirectionW: vec3f=normalize(scene.vEyePosition.xyz-fragmentInputs.vPositionW);
#ifdef NORMAL
var normalW: vec3f=normalize(fragmentInputs.vNormalW);
#else
var normalW: vec3f= vec3f(1.0,1.0,1.0);
#endif
var diffuseBase: vec3f= vec3f(0.,0.,0.);var info: lightingInfo;var shadow: f32=1.;var glossiness: f32=0.;var aggShadow: f32=0.;var numLights: f32=0.;
#include<lightFragment>[0..1]
#define CUSTOM_FRAGMENT_BEFORE_LIGHT_COMPOSITION
var color: vec4f= vec4f(uniforms.shadowColor,(1.0-clamp(shadow,0.,1.))*uniforms.alpha);
#include<logDepthFragment>
#include<fogFragment>
fragmentOutputs.color=color;
#define CUSTOM_FRAGMENT_MAIN_END
}
`,t.ShadersStoreWGSL[D]||(t.ShadersStoreWGSL[D]=O),k=[b,g,v,r,l,S,E,f,s,T,u,y];for(let n of k)t.IncludesShadersStoreWGSL[n.name]||(t.IncludesShadersStoreWGSL[n.name]=n.shader);A={name:D,shader:O}}))();export{A as shadowOnlyPixelShaderWGSL};