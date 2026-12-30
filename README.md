# Nila Fitting Studio

Interactive Three.js (`WebGPURenderer` + automatic WebGL2 fallback) + Rapier3D editorial try-on & soft-tissue biomechanics studio built around Nila (`public/models/nila.glb`).

## Run Locally on Windows (GPU / WebGPU Ready)

Requires **Node.js >= 20** and **Git**:

```powershell
git clone https://github.com/NIXSONRAJ/nila-studio.git
cd nila-studio
npm install
npm run dev
```

Open `http://127.0.0.1:5173/` in Chrome or Edge.

## Rebuilding `public/models/nila.glb` from Scratch (Optional)

```powershell
pip install numpy pillow scipy
gh release download Glbmodel --repo NIXSONRAJ/Model --pattern "Model.glb" --dir assets/models
python scripts/prepare_nila_glb.py
```
