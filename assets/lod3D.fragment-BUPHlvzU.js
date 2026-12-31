import{n}from"./rolldown-runtime-3_BB9ymo.js";import{Ah as t,Fa as e,Pa as r,jh as i}from"./index-BlD5iKAZ.js";var a,o,s,c;n((()=>{i(),e(),a=`lod3DPixelShader`,o=`precision highp float;precision highp sampler3D;
#ifndef USE_EXACT_SRGB_CONVERSIONS
#define USE_EXACT_SRGB_CONVERSIONS
#endif
#include<helperFunctions>
varying vec2 vUV;uniform sampler3D textureSampler;uniform float lod;uniform float slice;uniform int gamma; 
void main(void)
{ivec3 textureCoordinates=ivec3(vUV*vec2(textureSize(textureSampler,0).xy),int(slice));gl_FragColor=texelFetch(textureSampler,textureCoordinates,int(lod));if (gamma==0) {gl_FragColor.rgb=pow(gl_FragColor.rgb,vec3(GammaEncodePowerApprox));} else if (gamma==2) {gl_FragColor.rgb=toGammaSpaceExact(gl_FragColor.rgb);}}
`,t.ShadersStore[a]||(t.ShadersStore[a]=o),s=[r];for(let n of s)t.IncludesShadersStore[n.name]||(t.IncludesShadersStore[n.name]=n.shader);c={name:a,shader:o}}))();export{c as lod3DPixelShader};