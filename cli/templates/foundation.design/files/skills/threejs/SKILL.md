---
name: threejs
description: "Current three.js knowledge (r186, React Three Fiber 9.8 with drei 10.7, gltf-transform 4.5): scenes, cameras and the renderer, geometry, materials, lighting and shadows, textures, loaders, animation, interaction, shaders and TSL, post-processing, performance, asset optimisation and React Three Fiber, on WebGL and WebGPU. Use when writing or fixing any three.js or React Three Fiber code, adding a 3D object or scene to a page, or optimising glTF assets."
---

# three.js

Thirteen topic guides, each in its own folder. Read the one the task needs (its `SKILL.md`), not all of them. Each ends with a Common Mistakes list of outdated patterns; check your code against it.

| Folder | Read when |
|---|---|
| [threejs-fundamentals](threejs-fundamentals/SKILL.md) | Creating a scene: cameras, renderer, tone mapping, the loop, hierarchy, transforms, cleanup |
| [threejs-geometry](threejs-geometry/SKILL.md) | Shapes, 3D text, buffer attributes, merging, instancing, batching, points and lines |
| [threejs-materials](threejs-materials/SKILL.md) | Choosing and configuring materials, PBR, blending, stencil, node materials |
| [threejs-lighting](threejs-lighting/SKILL.md) | Lights and physical units, shadows, HDR environments, light probes |
| [threejs-textures](threejs-textures/SKILL.md) | Images on materials, colour spaces, UVs, cubemaps, render targets, texture memory |
| [threejs-loaders](threejs-loaders/SKILL.md) | Loading glTF (Draco, meshopt, KTX2), textures and environments, progress, disposal |
| [threejs-animation](threejs-animation/SKILL.md) | Keyframes, the mixer, skeletal and morph animation, blending clips |
| [threejs-interaction](threejs-interaction/SKILL.md) | Raycasting, camera controls, gizmos, drag, hover and selection |
| [threejs-shaders](threejs-shaders/SKILL.md) | Custom GLSL, extending built-in materials, TSL on WebGPU |
| [threejs-postprocessing](threejs-postprocessing/SKILL.md) | Bloom, depth of field, ambient occlusion, custom screen effects |
| [threejs-performance](threejs-performance/SKILL.md) | Draw calls, LOD, fill rate, shadows, per-frame CPU work, shader stalls |
| [threejs-asset-pipeline](threejs-asset-pipeline/SKILL.md) | Shrinking glTF with gltf-transform, texture compression, gltfjsx |
| [threejs-react-three-fiber](threejs-react-three-fiber/SKILL.md) | Scenes from React with React Three Fiber and drei |

In a page designed with `web-design`, a 3D piece is one live thing per screen: load it when it comes near the screen, show a still picture until it is ready, and keep to the limits under Performance in `.claude/skills/web-design/references/quality.md`. `.claude/skills/web-design/references/motion.md` says how it behaves with reduced motion.

## Credit

From [threejs-skills](https://github.com/CloudAI-X/threejs-skills) by CloudAI-X, under the MIT License (`LICENSE` in this folder). The topic folders are copied unchanged; this index was added by Praxis.
