# Third-party notices

This extension bundles or depends on the following projects. The authoritative
license texts for the bundled runtime are also copied into
`public/vendor/img-auto-parallax/` by `scripts/sync-vendor.mjs`.

## img-auto-parallax / img-auto-parallax-cdn

- Source: https://github.com/antfu/img-auto-parallax
- License: MIT
- Copyright: 2025-PRESENT Anthony Fu
- Bundled version: `img-auto-parallax-cdn` 0.3.1

## ONNX Runtime Web

- Source: https://github.com/microsoft/onnxruntime
- License: MIT
- Copyright: Microsoft Corporation
- Bundled through `img-auto-parallax-cdn`; the WebGPU build and its asyncify
  WASM binary are shipped with the extension.

## FastDepth

- Source: https://github.com/dwofk/fast-depth
- License: MIT
- Authors: Diana Wofk, Fangchang Ma, Tien-Ju Yang, Sertac Karaman, Vivienne Sze
- Model: `fastdepth-320x256.onnx` (about 5.4 MB)

## Depth Anything V2 Small

- Source: https://github.com/DepthAnything/Depth-Anything-V2
- Weights: https://huggingface.co/depth-anything/Depth-Anything-V2-Small
- ONNX export: https://huggingface.co/onnx-community/depth-anything-v2-small
- License: Apache-2.0
- Authors: Lihe Yang, Bingyi Kang, Zilong Huang, Zhen Zhao, Xiaogang Xu,
  Jiashi Feng, Hengshuang Zhao
- Model: `depth-anything-v2-small-q4f16.onnx` (about 19 MB)
- Note: only the Small variant is Apache-2.0; Base and Large are not bundled.

## vgpu

- Source: https://github.com/vercel-labs/vgpu
- License: MIT
- Used by `img-auto-parallax` for WebGPU rendering.

## Development-only tooling

WXT, Vite, Vitest, happy-dom, TypeScript and pnpm are development
dependencies and are not shipped in the extension bundle.
