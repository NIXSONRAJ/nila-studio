# Nila Fitting Studio

Interactive Three.js (`WebGPURenderer` + automatic WebGL2 fallback) + Rapier3D editorial try-on & soft-tissue biomechanics studio built around Nila (`nila.glb`).

## Quick Start on Windows / macOS / Linux

Requires **Node.js >= 20** (`npm`) and the GitHub CLI (`gh`) (or manual download of `nila.glb` from the GitHub Release).

```powershell
# 1. Clone and download the prebuilt 108 MB nila.glb model asset
git clone https://github.com/NIXSONRAJ/nila-studio.git
cd nila-studio
gh release download v1.0.0 --repo NIXSONRAJ/nila-studio --pattern "nila.glb" --dir public/models

# 2. Install packages and launch Vite locally (uses your local GPU WebGPU when supported)
npm install
npm run dev
```

Then open the URL printed by Vite (default `http://127.0.0.1:5173/`) in Chrome or Edge.

## Rebuilding `public/models/nila.glb` from Scratch (Optional)

If you want to regenerate `nila.glb` from `Model.glb` locally:

```powershell
pip install numpy pillow scipy
gh release download Glbmodel --repo NIXSONRAJ/Model --pattern "Model.glb" --dir assets/models
python scripts/prepare_nila_glb.py
```
