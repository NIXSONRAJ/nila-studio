import{n}from"./rolldown-runtime-3_BB9ymo.js";import{Ah as t,es as e,jh as r,ns as i,rs as a,ts as o}from"./index-BlD5iKAZ.js";var s,c,l,u;n((()=>{r(),e(),i(),s=`volumetricLightingRenderVolumeVertexShader`,c=`#include<sceneUboDeclaration>
#include<meshUboDeclaration>
attribute position : vec3f;varying vWorldPos: vec4f;@vertex
fn main(input : VertexInputs)->FragmentInputs {let worldPos=mesh.world*vec4f(vertexInputs.position,1.0);vertexOutputs.vWorldPos=worldPos;vertexOutputs.position=scene.viewProjection*worldPos;}
`,t.ShadersStoreWGSL[s]||(t.ShadersStoreWGSL[s]=c),l=[o,a];for(let n of l)t.IncludesShadersStoreWGSL[n.name]||(t.IncludesShadersStoreWGSL[n.name]=n.shader);u={name:s,shader:c}}))();export{u as volumetricLightingRenderVolumeVertexShaderWGSL};