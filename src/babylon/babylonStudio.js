import "@babylonjs/loaders/glTF";
import {
  ArcRotateCamera,
  Color3,
  Color4,
  ColorCurves,
  Constants,
  CubeMapToSphericalPolynomialTools,
  DefaultRenderingPipeline,
  DirectionalLight,
  Engine,
  HemisphericLight,
  ImageProcessingConfiguration,
  MeshBuilder,
  ParticleSystem,
  PBRMaterial,
  PhysicsViewer,
  RawCubeTexture,
  RawTexture,
  Scene,
  SceneLoader,
  ShadowGenerator,
  SpotLight,
  SSAO2RenderingPipeline,
  Texture,
  TransformNode,
  Vector3,
  WebGPUEngine,
} from "@babylonjs/core";
import {
  configureNilaMaterials,
  createBiomechUniformState,
} from "./nilaSkinMaterial.js";
import { NilaBiomechanicsController } from "./muscleBiomechanics.js";
import { HavokBiomechPhysics } from "./havokSoftBody.js";
import { BabylonWardrobeManager } from "./babylonWardrobe.js";
import { NatuPyDualSolver } from "./natupySolver.js";

const CAMERA_PRESETS = {
  front: { alpha: Math.PI * 0.5, beta: 1.44, radius: 3.14, target: [0, 1.01, 0] },
  side: { alpha: 0.14, beta: 1.44, radius: 2.94, target: [0, 0.99, 0] },
  back: { alpha: -Math.PI * 0.5, beta: 1.44, radius: 2.94, target: [0, 0.99, 0] },
  face: { alpha: Math.PI * 0.5 + 0.08, beta: 1.46, radius: 0.60, target: [0, 1.52, 0.03] },
  hips: { alpha: 0.42, beta: 1.49, radius: 1.24, target: [0, 0.83, 0] },
};

const LIGHTING_VFX_PRESETS = {
  gta6: {
    label: "GTA-6 Cinema",
    keyIntensity: 2.68,
    keyColor: [1.0, 0.945, 0.875],
    rimIntensity: 2.50,
    rimColor: [0.80, 0.89, 1.0],
    fillIntensity: 0.66,
    fillColor: [0.82, 0.88, 0.98],
    hemiIntensity: 0.40,
    exposure: 1.18,
    contrast: 1.18,
    curvesWarm: 16,
    shadowsDensity: 22,
  },
  golden_hour: {
    label: "Golden Hour",
    keyIntensity: 2.95,
    keyColor: [1.0, 0.83, 0.64],
    rimIntensity: 2.75,
    rimColor: [1.0, 0.86, 0.68],
    fillIntensity: 0.58,
    fillColor: [0.88, 0.78, 0.74],
    hemiIntensity: 0.44,
    exposure: 1.22,
    contrast: 1.16,
    curvesWarm: 38,
    shadowsDensity: 18,
  },
  editorial: {
    label: "Editorial Studio",
    keyIntensity: 2.55,
    keyColor: [1.0, 0.97, 0.94],
    rimIntensity: 2.25,
    rimColor: [0.86, 0.92, 1.0],
    fillIntensity: 0.64,
    fillColor: [0.88, 0.92, 0.98],
    hemiIntensity: 0.40,
    exposure: 1.14,
    contrast: 1.14,
    curvesWarm: 6,
    shadowsDensity: 12,
  },
  rain_neon: {
    label: "Monsoon Neon",
    keyIntensity: 2.24,
    keyColor: [0.78, 0.92, 1.0],
    rimIntensity: 2.95,
    rimColor: [0.96, 0.55, 0.94],
    fillIntensity: 0.72,
    fillColor: [0.48, 0.74, 0.98],
    hemiIntensity: 0.34,
    exposure: 1.16,
    contrast: 1.24,
    curvesWarm: -16,
    shadowsDensity: 30,
  },
};

function createAtmosphericDust(scene) {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5) / size - 0.5;
      const dy = (y + 0.5) / size - 0.5;
      const dist = Math.hypot(dx, dy) * 2.0;
      const glow = Math.max(0, Math.pow(Math.max(0, 1 - dist), 2.2));
      const idx = (y * size + x) * 4;
      data[idx + 0] = 255;
      data[idx + 1] = 242;
      data[idx + 2] = 228;
      data[idx + 3] = Math.round(glow * 255);
    }
  }
  const tex = RawTexture.CreateRGBATexture(data, size, size, scene, false, false, Texture.BILINEAR_SAMPLINGMODE);
  tex.hasAlpha = true;
  const ps = new ParticleSystem("AtelierDust", 72, scene);
  ps.particleTexture = tex;
  ps.emitter = new Vector3(0, 0.95, 0);
  ps.minEmitBox = new Vector3(-0.75, -0.75, -0.65);
  ps.maxEmitBox = new Vector3(0.75, 0.95, 0.65);
  ps.color1 = new Color4(1.0, 0.92, 0.80, 0.14);
  ps.color2 = new Color4(0.84, 0.92, 1.0, 0.12);
  ps.colorDead = new Color4(0.9, 0.9, 1.0, 0.0);
  ps.minSize = 0.004;
  ps.maxSize = 0.012;
  ps.minLifeTime = 4.5;
  ps.maxLifeTime = 8.5;
  ps.emitRate = 8;
  ps.minEmitPower = 0.015;
  ps.maxEmitPower = 0.055;
  ps.direction1 = new Vector3(-0.04, 0.08, -0.04);
  ps.direction2 = new Vector3(0.04, 0.18, 0.04);
  ps.blendMode = ParticleSystem.BLENDMODE_ADD;
  ps.start();
  return ps;
}

/**
 * Generates an instant offline 6-face Studio Softbox IBL CubeTexture (zero external CDN calls),
 * providing crisp corneal catchlights, warm studio key bounce, and cool rim depth.
 */
function createStudioEnvironmentCube(scene) {
  const size = 64;
  const faces = [];
  // Face order: +X, -X, +Y, -Y, +Z, -Z
  const dirs = [
    (u, v) => [1, -v, -u],
    (u, v) => [-1, -v, u],
    (u, v) => [u, 1, v],
    (u, v) => [u, -1, -v],
    (u, v) => [u, -v, 1],
    (u, v) => [-u, -v, -1],
  ];

  for (let f = 0; f < 6; f++) {
    const buf = new Uint8Array(size * size * 4);
    const fn = dirs[f];
    for (let y = 0; y < size; y++) {
      const v = (y / (size - 1)) * 2 - 1;
      for (let x = 0; x < size; x++) {
        const u = (x / (size - 1)) * 2 - 1;
        const [rx, ry, rz] = fn(u, v);
        const len = Math.hypot(rx, ry, rz) || 1;
        const nx = rx / len;
        const ny = ry / len;
        const nz = rz / len;

        // "Studio Small 08" inspired high-contrast dark studio room with focused octaboxes
        const up = Math.max(0, ny * 0.5 + 0.5);
        let r = 24 + up * 26;
        let g = 22 + up * 25;
        let b = 26 + up * 28;

        // Overhead warm softbox (+Y)
        if (ny > 0.72 && Math.abs(nx) < 0.42 && Math.abs(nz) < 0.42) {
          r += 145;
          g += 136;
          b += 122;
        }
        // Focused camera-right octabox (+X, +Y, +Z) - crisp catchlights & cheekbone wrap without washing out corneas
        if (nx > 0.25 && nx < 0.72 && ny > 0.15 && ny < 0.65 && nz > 0.32) {
          r += 172;
          g += 158;
          b += 138;
        }
        // Subtle cool side bounce (-X)
        if (nx < -0.58 && Math.abs(ny) < 0.45 && Math.abs(nz) < 0.55) {
          r += 34;
          g += 42;
          b += 56;
        }
        // Back kicker hair/rim strip (-Z)
        if (nz < -0.68 && ny > 0.12 && ny < 0.72) {
          r += 96;
          g += 110;
          b += 132;
        }

        const idx = (y * size + x) * 4;
        buf[idx + 0] = Math.min(255, Math.max(0, Math.round(r)));
        buf[idx + 1] = Math.min(255, Math.max(0, Math.round(g)));
        buf[idx + 2] = Math.min(255, Math.max(0, Math.round(b)));
        buf[idx + 3] = 255;
      }
    }
    faces.push(buf);
  }

  const cube = new RawCubeTexture(
    scene,
    faces,
    size,
    Constants.TEXTUREFORMAT_RGBA,
    Constants.TEXTURETYPE_UNSIGNED_BYTE,
    true,
    false,
    Texture.TRILINEAR_SAMPLINGMODE
  );
  cube.name = "LocalStudioSoftboxIBL";
  cube.gammaSpace = false;
  // Precompute irradiance SH directly from CPU face buffers so WebGPU PBR shaders never block on GPU cubemap readPixels
  try {
    const sp = CubeMapToSphericalPolynomialTools.ConvertCubeMapToSphericalPolynomial({
      size,
      right: faces[0],
      left: faces[1],
      up: faces[2],
      down: faces[3],
      front: faces[4],
      back: faces[5],
      format: Constants.TEXTUREFORMAT_RGBA,
      type: Constants.TEXTURETYPE_UNSIGNED_BYTE,
      gammaSpace: false,
    });
    if (sp) {
      cube.sphericalPolynomial = sp;
      if (cube.getInternalTexture()) {
        cube.getInternalTexture()._sphericalPolynomialComputed = true;
      }
    }
  } catch (err) {
    console.warn("[NilaStudio] CubeMap spherical polynomial precompute skipped:", err);
  }
  return cube;
}

export async function createBabylonNilaStudio(canvas, hooks = {}) {
  const { onProgress, onTelemetry, onTouch } = hooks;
  const qs = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  const forceWebgl = qs?.get("renderer") === "webgl";
  const forcePrePass = qs?.get("forceprepass") === "1";
  onProgress?.(6, "Detecting WebGPU / WebGL2 hardware backend...");

  let engine;
  let backendName = "WebGL2";
  let colorBytesLimit = 128;
  let isWebGpu = false;
  let isSoftwareWebGpu = false;
  const triggerWebglFallbackOnce = (reason) => {
    try {
      if (typeof window === "undefined" || qs?.get("renderer")) return;
      if (window.sessionStorage?.getItem("nila_wgpu_fallback_once") === "1") return;
      window.sessionStorage?.setItem("nila_wgpu_fallback_once", "1");
      console.warn(`[NilaStudio] Switching to WebGL2 (${reason})...`);
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set("renderer", "webgl");
      window.location.replace(nextUrl.toString());
    } catch {
      // ignore fallback navigation errors
    }
  };

  if (!forceWebgl) {
    try {
      const webgpuOk = await WebGPUEngine.IsSupportedAsync;
      const probeAdapter = webgpuOk ? await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" }) : null;
      if (probeAdapter) {
        const adapterInfoStr = [
          probeAdapter?.info?.vendor,
          probeAdapter?.info?.architecture,
          probeAdapter?.info?.description,
          probeAdapter?.info?.device,
        ]
          .filter(Boolean)
          .join(" ");
        isSoftwareWebGpu =
          Boolean(probeAdapter?.isFallbackAdapter) ||
          /SwiftShader|llvmpipe|Software|Microsoft Basic Render/i.test(adapterInfoStr);
        const adapterColorBytes = Number(probeAdapter?.limits?.maxColorAttachmentBytesPerSample || 32);
        const requestedColorBytes = adapterColorBytes > 32 ? Math.min(128, adapterColorBytes) : 32;
        engine = new WebGPUEngine(canvas, {
          antialias: true,
          powerPreference: "high-performance",
          adaptToDeviceRatio: true,
          deviceDescriptor:
            requestedColorBytes > 32
              ? { requiredLimits: { maxColorAttachmentBytesPerSample: requestedColorBytes } }
              : undefined,
        });
        await engine.initAsync();
        colorBytesLimit = Number(engine._deviceLimits?.maxColorAttachmentBytesPerSample || requestedColorBytes);
        isWebGpu = true;
        backendName = isSoftwareWebGpu ? `WebGPU (${adapterInfoStr.slice(0, 32) || "Software"})` : "WebGPU (WGSL)";
        try {
          let earlyErrors = 0;
          engine._device?.addEventListener?.("uncapturederror", () => {
            earlyErrors++;
            if (earlyErrors >= 2 && (engine._frameId || 0) < 15) {
              triggerWebglFallbackOnce("WebGPU validation error");
            }
          });
          engine._device?.lost?.then((info) => {
            if (!engine?._isDisposed && info?.reason !== "destroyed" && !isSoftwareWebGpu) {
              triggerWebglFallbackOnce(`WebGPU device lost: ${info?.message || info?.reason || "unknown"}`);
            }
          });
        } catch {
          // ignore listener attachment failures
        }
      }
    } catch (err) {
      console.warn("[NilaStudio] WebGPU init failed, falling back to WebGL2:", err);
      try {
        engine?.dispose?.();
      } catch {
        // ignore dispose error
      }
      engine = null;
      isWebGpu = false;
      isSoftwareWebGpu = false;
    }
  }

  if (!engine) {
    engine = new Engine(canvas, true, {
      preserveDrawingBuffer: true,
      stencil: true,
      powerPreference: "high-performance",
      adaptToDeviceRatio: true,
    });
    const glRenderer = engine.getGlInfo?.().renderer || "Hardware";
    backendName = `WebGL2 (${glRenderer.slice(0, 38)})`;
    colorBytesLimit = 128;
    isWebGpu = false;
    isSoftwareWebGpu = false;
  }

  const isTouchDevice =
    typeof window !== "undefined" &&
    ((navigator?.maxTouchPoints || 0) > 0 || window.innerWidth <= 960);
  const rawDpr = typeof window !== "undefined" ? (window.devicePixelRatio || 1) : 1;
  const clampedDpr = Math.min(rawDpr, isTouchDevice ? 1.35 : 1.75);
  const clampedScale = 1 / Math.max(1, clampedDpr);
  if (rawDpr - clampedDpr > 0.05) {
    try {
      engine.setHardwareScalingLevel(clampedScale);
    } catch {
      // ignore hardware scaling error on exotic drivers
    }
  }

  const isSoftwareGpu = isSoftwareWebGpu || /SwiftShader|llvmpipe|Software|Microsoft Basic Render/i.test(backendName);
  const enableHighEffects = forcePrePass || !isSoftwareGpu;
  // Babylon 9 WebGPU silently produces blank frames when MSAA HDR DefaultRenderingPipeline or MRT SSAO2 PrePass is active;
  // on WebGPU rely on native hardware MSAA + WGSL NilaSkinBiomechPlugin dermal subsurface & ACES image processing.
  const allowMultiMrtPrePass = enableHighEffects && !isWebGpu;
  const allowPostPipeline = enableHighEffects && !isWebGpu;
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  // Sculpted Atelier charcoal studio backdrop for maximum skin SSS luminosity, hair rim halo & editorial depth
  scene.clearColor = new Color4(0.105, 0.098, 0.108, 1.0);
  scene.ambientColor = new Color3(0.08, 0.072, 0.068);
  const colorCurves = new ColorCurves();
  colorCurves.globalHue = 22;
  colorCurves.globalSaturation = 16;
  colorCurves.highlightsHue = 32;
  colorCurves.highlightsSaturation = 16;
  colorCurves.highlightsExposure = 18;
  colorCurves.shadowsHue = 215;
  colorCurves.shadowsSaturation = 14;
  colorCurves.shadowsDensity = 22;

  scene.imageProcessingConfiguration.toneMappingEnabled = true;
  scene.imageProcessingConfiguration.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
  scene.imageProcessingConfiguration.exposure = LIGHTING_VFX_PRESETS.gta6.exposure;
  scene.imageProcessingConfiguration.contrast = LIGHTING_VFX_PRESETS.gta6.contrast;
  scene.imageProcessingConfiguration.colorCurvesEnabled = true;
  scene.imageProcessingConfiguration.colorCurves = colorCurves;

  // Instant local high-contrast PBR IBL studio softbox cube (zero CDN requests)
  scene.environmentTexture = createStudioEnvironmentCube(scene);
  scene.environmentIntensity = 0.66;

  // Create studio camera facing +Z front face smoothly in RHS
  const pInit = CAMERA_PRESETS.front;
  const camera = new ArcRotateCamera(
    "StudioCamera",
    pInit.alpha,
    pInit.beta,
    pInit.radius,
    new Vector3(...pInit.target),
    scene
  );
  camera.minZ = 0.05;
  camera.maxZ = 40;
  camera.lowerRadiusLimit = 0.34;
  camera.upperRadiusLimit = 5.2;
  camera.lowerBetaLimit = 0.18;
  camera.upperBetaLimit = Math.PI - 0.14;
  camera.wheelPrecision = 42;
  camera.pinchPrecision = 80;
  camera.inertia = 0.84;
  camera.attachControl(canvas, true);

  const hemi = new HemisphericLight("StudioHemi", new Vector3(0, 1, 0.25), scene);
  hemi.intensity = LIGHTING_VFX_PRESETS.gta6.hemiIntensity;
  hemi.diffuse = new Color3(0.92, 0.94, 0.98);
  hemi.groundColor = new Color3(0.36, 0.26, 0.22);

  const keyLight = new DirectionalLight("KeySoftbox", new Vector3(-0.42, -0.62, -0.78).normalize(), scene);
  keyLight.position = new Vector3(1.5, 2.55, 2.05);
  keyLight.intensity = LIGHTING_VFX_PRESETS.gta6.keyIntensity;
  keyLight.diffuse = new Color3(...LIGHTING_VFX_PRESETS.gta6.keyColor);

  const rimLight = new DirectionalLight("RimHalo", new Vector3(0.48, -0.32, 0.82).normalize(), scene);
  rimLight.position = new Vector3(-1.35, 2.35, -2.0);
  rimLight.intensity = LIGHTING_VFX_PRESETS.gta6.rimIntensity;
  rimLight.diffuse = new Color3(...LIGHTING_VFX_PRESETS.gta6.rimColor);

  const fillLight = new DirectionalLight("CoolSideFill", new Vector3(0.75, -0.18, -0.45).normalize(), scene);
  fillLight.position = new Vector3(-1.6, 1.5, 1.1);
  fillLight.intensity = LIGHTING_VFX_PRESETS.gta6.fillIntensity;
  fillLight.diffuse = new Color3(...LIGHTING_VFX_PRESETS.gta6.fillColor);

  const catchLight = new SpotLight(
    "EyeCatchlight",
    new Vector3(0.16, 1.69, 1.25),
    new Vector3(-0.11, -0.12, -1.0).normalize(),
    Math.PI * 0.28,
    8,
    scene
  );
  catchLight.intensity = 0.36;
  catchLight.diffuse = new Color3(1.0, 0.98, 0.96);

  const dustParticles = enableHighEffects ? createAtmosphericDust(scene) : null;

  const shadowGen = new ShadowGenerator(enableHighEffects ? 2048 : 1024, keyLight);
  shadowGen.usePercentageCloserFiltering = enableHighEffects;
  shadowGen.filteringQuality = enableHighEffects ? ShadowGenerator.QUALITY_HIGH : ShadowGenerator.QUALITY_LOW;
  shadowGen.bias = 0.0004;
  shadowGen.normalBias = 0.012;

  // Ground matte studio plinth
  const plinth = MeshBuilder.CreateDisc("StudioFloor", { radius: 2.8, tessellation: 72 }, scene);
  plinth.rotation.x = -Math.PI * 0.5;
  plinth.position.y = -0.002;
  const plinthMat = new PBRMaterial("StudioFloorMat", scene);
  plinthMat.albedoColor = new Color3(0.15, 0.142, 0.155);
  plinthMat.roughness = 0.92;
  plinthMat.metallic = 0.0;
  plinth.material = plinthMat;
  plinth.receiveShadows = true;
  plinth.isPickable = false;

  // Full MSAA/Bloom/SSAO2 on WebGL2 GPUs; WebGPU uses native hardware MSAA + direct ACES + WGSL SSS (zero MRT blank screen)
  if (allowPostPipeline) {
    try {
      const pipeline = new DefaultRenderingPipeline("StudioPipeline", true, scene, [camera]);
      pipeline.samples = 4;
      pipeline.fxaaEnabled = true;
      pipeline.bloomEnabled = true;
      pipeline.bloomThreshold = 0.88;
      pipeline.bloomWeight = 0.14;
      pipeline.bloomKernel = 40;
    } catch {
      // Ignore pipeline init failure on restricted drivers
    }
    if (allowMultiMrtPrePass) {
      try {
        const ssao = new SSAO2RenderingPipeline(
          "StudioSSAO2",
          scene,
          { ssaoRatio: 0.5, blurRatio: 0.5 },
          [camera],
          false
        );
        ssao.radius = 0.22;
        ssao.totalStrength = 0.48;
        ssao.expensiveBlur = true;
        ssao.samples = 16;
        ssao.maxZ = 8;
      } catch {
        // Ignore SSAO2 failure if hardware float targets are unavailable
      }
    }
  }

  onProgress?.(20, "Loading Nila 4K GLB, 75 morphs & NatuPy FEM coefficients...");
  const rawBase = import.meta.env?.BASE_URL || "./";
  const assetBase = rawBase.endsWith("/") ? rawBase : `${rawBase}/`;
  const modelRootUrl = new URL(`${assetBase}models/`, document.baseURI).href;
  const natupyUrl = new URL(`${assetBase}physics/natupy_534.json`, document.baseURI).href;

  const loadMeshWithRetry = async (maxAttempts = 3) => {
    let lastErr = null;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await SceneLoader.ImportMeshAsync("", modelRootUrl, "nila.glb", scene, (evt) => {
          if (evt.lengthComputable && evt.total > 0) {
            const pct = 20 + Math.round((evt.loaded / evt.total) * 58);
            const mbDone = (evt.loaded / 1048576).toFixed(1);
            const mbTotal = (evt.total / 1048576).toFixed(1);
            onProgress?.(
              pct,
              `Downloading Nila 4K body (${mbDone} / ${mbTotal} MB${attempt > 1 ? ` · retry ${attempt}` : ""})…`
            );
          }
        });
      } catch (err) {
        lastErr = err;
        if (attempt < maxAttempts) {
          onProgress?.(22, `Network hiccup loading model — retrying (${attempt}/${maxAttempts})…`);
          await new Promise((r) => setTimeout(r, 700 * attempt));
        }
      }
    }
    throw lastErr || new Error("Failed to download Nila GLB asset");
  };

  const [result, natupyBundle] = await Promise.all([
    loadMeshWithRetry(3),
    fetch(natupyUrl).then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);

  const renderableMeshes = (result.meshes || []).filter((m) => m.getTotalVertices() > 0);
  if (renderableMeshes.length === 0) {
    throw new Error(`No renderable meshes loaded from ${modelRootUrl}nila.glb`);
  }

  const rootContainer = new TransformNode("NilaCharacterRoot", scene);
  const loadedRoot = result.meshes[0];
  if (loadedRoot) {
    loadedRoot.parent = rootContainer;
    loadedRoot.rotationQuaternion = null;
    loadedRoot.rotation.set(0, 0, 0);
  }

  for (const m of result.meshes) {
    if (m.getTotalVertices() > 0) {
      m.alwaysSelectAsActiveMesh = true;
      shadowGen.addShadowCaster(m, true);
    }
    const nm = (m.name || "").toLowerCase();
    // Pickable only on skin and skinfit clothing for tactile touch physics
    m.isPickable = nm.includes("fitted body") || nm.includes("skinfit") || nm.includes("primitive1");
  }

  onProgress?.(82, "Activating Babylon PBR SubSurface, Pore DetailMap & Biomech Shader...");
  const uniformState = createBiomechUniformState();
  const matInfo = configureNilaMaterials(scene, result.meshes, uniformState, allowMultiMrtPrePass);
  const bodyMesh = result.meshes.find(
    (m) => m.morphTargetManager && m.morphTargetManager.numTargets >= 60 && m.name.toLowerCase().includes("fitted")
  ) || result.meshes.find((m) => m.morphTargetManager && m.morphTargetManager.numTargets >= 60);

  const skeleton = result.skeletons[0] || null;
  const biomech = new NilaBiomechanicsController(skeleton, result.meshes, uniformState);
  biomech.setRootNode(rootContainer);

  onProgress?.(91, "Initializing Havok WASM Physics & NatuPy FEM Solver...");
  const havok = new HavokBiomechPhysics(scene, biomech, uniformState);
  await havok.init();
  if (natupyBundle) {
    havok.attachNatuPy(new NatuPyDualSolver(natupyBundle, "sports"));
  }

  const wardrobe = new BabylonWardrobeManager(
    scene,
    result.meshes,
    bodyMesh,
    biomech,
    havok,
    uniformState
  );

  // Camera smooth target transition
  let camGoal = null;
  const setCameraView = (key) => {
    const preset = CAMERA_PRESETS[key] || CAMERA_PRESETS.front;
    camGoal = {
      alpha: preset.alpha,
      beta: preset.beta,
      radius: preset.radius,
      target: new Vector3(...preset.target),
      progress: 0,
    };
  };

  // Interactive Pointer State: Touch Soft-Tissue mode vs Orbit mode
  let interactionMode = "touch";
  let inspectorToken = null;
  let physicsViewer = null;
  let physicsDebugShown = false;

  const togglePhysicsDebug = () => {
    if (!physicsViewer) physicsViewer = new PhysicsViewer(scene);
    physicsDebugShown = !physicsDebugShown;
    for (const b of havok.boneBodies) {
      if (physicsDebugShown) physicsViewer.showBody(b.body);
      else physicsViewer.hideBody(b.body);
    }
    for (const s of havok.softNodes) {
      if (physicsDebugShown) physicsViewer.showBody(s.dynBody);
      else physicsViewer.hideBody(s.dynBody);
    }
    return physicsDebugShown;
  };

  const toggleInspector = async () => {
    if (inspectorToken) {
      await inspectorToken.dispose();
      inspectorToken = null;
      return false;
    }
    const { ShowInspector } = await import("@babylonjs/inspector");
    inspectorToken = ShowInspector(scene, {
      layoutMode: "inline",
      autoResizeEngine: true,
    });
    return true;
  };

  let cameraDetachedForTouch = false;
  let activeGrabType = null;
  let lastClothPtr = null;
  let wireframeEnabled = false;
  const detachCamForTouch = () => {
    if (!cameraDetachedForTouch) {
      camera.detachControl();
      cameraDetachedForTouch = true;
    }
  };
  const reattachCam = () => {
    if (cameraDetachedForTouch) {
      camera.attachControl(canvas, true);
      cameraDetachedForTouch = false;
    }
  };

  canvas.addEventListener("pointerdown", (e) => {
    const pick = scene.pick(scene.pointerX, scene.pointerY, (m) => m.isPickable);
    if (interactionMode === "touch" && pick?.hit) {
      detachCamForTouch();
      if (wardrobe.skirtSim && pick.pickedMesh === wardrobe.skirtSim.mesh && wardrobe.skirtSim.startClothGrab(pick.pickedPoint)) {
        activeGrabType = "cloth";
        lastClothPtr = { x: e.clientX, y: e.clientY };
        onTouch?.({
          active: true,
          point: pick.pickedPoint,
          mode: "Cloth Pinch",
          zone: "Pleated Skirt Cloth",
          compliance: 1.0,
          activeWaves: havok.telemetry.activeWaves,
        });
      } else if (havok.startTouch(pick, e)) {
        activeGrabType = havok._activeWave ? "tissue" : "slap";
        onTouch?.({
          active: true,
          point: pick.pickedPoint,
          mode: e.shiftKey || e.button === 2 ? "Pinch Lift" : havok.gestureMode === "slap" ? "Slap Impact" : `${havok.gestureMode[0].toUpperCase()}${havok.gestureMode.slice(1)}`,
          zone: havok.telemetry.touchZoneLabel,
          compliance: havok.telemetry.touchCompliance,
          activeWaves: havok.telemetry.activeWaves,
        });
      } else {
        reattachCam();
      }
    }
  });

  window.addEventListener("pointermove", (e) => {
    if (!cameraDetachedForTouch) return;
    if (activeGrabType === "cloth" && wardrobe.skirtSim && lastClothPtr) {
      const dx = e.clientX - lastClothPtr.x;
      const dy = e.clientY - lastClothPtr.y;
      lastClothPtr = { x: e.clientX, y: e.clientY };
      wardrobe.skirtSim.moveClothGrab(dx, dy, camera);
      onTouch?.({
        active: true,
        point: wardrobe.skirtSim.grabTarget,
        mode: "Cloth Drape Pull",
        zone: "Pleated Skirt Cloth",
        compliance: 1.0,
      });
    } else if (activeGrabType === "tissue") {
      const pick = scene.pick(scene.pointerX, scene.pointerY, (m) => m.isPickable);
      havok.moveTouch(pick, e, camera);
      onTouch?.({
        active: true,
        force: havok.telemetry.touchForce,
        point: pick?.pickedPoint || havok._activeWave?.anchor,
        mode: e.shiftKey || e.buttons === 2 ? "Tissue Pull" : "Tissue Grab",
        zone: havok.telemetry.touchZoneLabel,
        compliance: havok.telemetry.touchCompliance,
        activeWaves: havok.telemetry.activeWaves,
      });
    }
  });

  const endPointer = () => {
    if (cameraDetachedForTouch) {
      if (activeGrabType === "cloth") {
        wardrobe.skirtSim?.endClothGrab();
      } else if (activeGrabType === "tissue") {
        havok.endTouch();
      }
      activeGrabType = null;
      lastClothPtr = null;
      reattachCam();
      onTouch?.({ active: false });
    }
  };
  window.addEventListener("pointerup", endPointer);
  window.addEventListener("pointercancel", endPointer);
  canvas.addEventListener("contextmenu", (e) => {
    if (interactionMode === "touch") e.preventDefault();
  });

  // Main real-time render + physics + muscle biomechanics loop
  let startTime = performance.now();
  let lastTime = startTime;
  let telemetryTimer = 0;
  let emaFps = 15;

  engine.runRenderLoop(() => {
    const now = performance.now();
    const rawDt = Math.max(0.001, (now - lastTime) * 0.001);
    const dt = Math.min(0.05, rawDt);
    const elapsed = (now - startTime) * 0.001;
    lastTime = now;
    const instFps = 1 / rawDt;
    emaFps = emaFps * 0.85 + instFps * 0.15;

    if (camGoal) {
      const f = Math.min(1, dt * 6.5);
      camera.alpha += (camGoal.alpha - camera.alpha) * f;
      camera.beta += (camGoal.beta - camera.beta) * f;
      camera.radius += (camGoal.radius - camera.radius) * f;
      Vector3.LerpToRef(camera.target, camGoal.target, f, camera.target);
      if (Math.abs(camGoal.alpha - camera.alpha) < 0.004 && Math.abs(camGoal.radius - camera.radius) < 0.01) {
        camGoal = null;
      }
    }

    const phys = havok.step(dt);
    biomech.update(dt, elapsed, phys, rawDt);
    wardrobe.update(dt, elapsed);

    telemetryTimer += dt;
    if (telemetryTimer >= 0.09) {
      telemetryTimer = 0;
      const measuredFps = engine.getFps();
      onTelemetry?.({
        fps: Math.max(1, Math.round(measuredFps > 0 ? measuredFps : emaFps)),
        backend: backendName,
        havokNodes: phys.softNodesCount,
        havokColliders: phys.colliderCount,
        activations: biomech.activations,
        measurements: biomech.measurements,
        stretch: biomech.activations.skinStretch,
        touchForce: phys.touchForce,
        activeWaves: phys.activeWaves,
        touchZoneLabel: phys.touchZoneLabel,
        touchCompliance: phys.touchCompliance,
        bounceHz: phys.bounceHz,
        boinkCount: phys.boinkCount,
        gestureMode: phys.gestureMode,
        lookMode: uniformState.lookMode,
        morphCount: bodyMesh?.morphTargetManager?.numTargets || 0,
        natupy: phys.natupy,
        volumeBaseCc: phys.volumeBaseCc,
        volumeCurrentCc: phys.volumeCurrentCc,
        nippleDyMm: phys.nippleDyMm,
        upperLobeDyMm: phys.upperLobeDyMm,
        gravityMode: phys.gravityMode,
        neckGap: phys.neckGap || wardrobe.neckGapTelemetry,
      });
    }

    scene.render();
  });

  const onResize = () => {
    engine.resize();
    if (rawDpr - clampedDpr > 0.05) {
      try {
        engine.setHardwareScalingLevel(clampedScale);
      } catch {
        // ignore scaling error
      }
    }
  };
  window.addEventListener("resize", onResize);

  const onContextLost = (ev) => {
    ev?.preventDefault?.();
    console.warn("[NilaStudio] WebGL context lost — waiting for restore or safe reload.");
  };
  canvas.addEventListener("webglcontextlost", onContextLost);

  let watchdogTimer = null;

  onProgress?.(100, "Babylon Studio & Havok Physics Ready");

  const skinMat = matInfo.byName.get("Fitted body")?.material || null;
  let oilGlowActive = false;
  let backdropMode = "atelier";
  const graphicsProfile = {
    lightingPreset: "gta6",
    exposure: LIGHTING_VFX_PRESETS.gta6.exposure,
    contrast: LIGHTING_VFX_PRESETS.gta6.contrast,
    keyIntensity: LIGHTING_VFX_PRESETS.gta6.keyIntensity,
    rimIntensity: LIGHTING_VFX_PRESETS.gta6.rimIntensity,
    hairGloss: 0.86,
    eyeWetness: 0.24,
    skinRoughness: skinMat?.roughness ?? 0.72,
    skinCoat: skinMat?.clearCoat?.intensity ?? 0.06,
    particlesEnabled: Boolean(dustParticles),
  };

  const setLightingPreset = (presetKey = "gta6") => {
    const key = presetKey in LIGHTING_VFX_PRESETS ? presetKey : "gta6";
    const p = LIGHTING_VFX_PRESETS[key];
    graphicsProfile.lightingPreset = key;
    graphicsProfile.exposure = p.exposure;
    graphicsProfile.contrast = p.contrast;
    graphicsProfile.keyIntensity = p.keyIntensity;
    graphicsProfile.rimIntensity = p.rimIntensity;

    keyLight.intensity = p.keyIntensity;
    keyLight.diffuse = new Color3(...p.keyColor);
    rimLight.intensity = p.rimIntensity;
    rimLight.diffuse = new Color3(...p.rimColor);
    fillLight.intensity = p.fillIntensity;
    fillLight.diffuse = new Color3(...p.fillColor);
    hemi.intensity = backdropMode === "gallery" ? p.hemiIntensity + 0.16 : p.hemiIntensity;

    scene.imageProcessingConfiguration.exposure = p.exposure;
    scene.imageProcessingConfiguration.contrast = p.contrast;
    if (colorCurves) {
      colorCurves.globalHue = p.curvesWarm >= 0 ? 22 : 210;
      colorCurves.globalSaturation = Math.abs(p.curvesWarm);
      colorCurves.highlightsHue = p.curvesWarm >= 0 ? 32 : 200;
      colorCurves.highlightsSaturation = Math.min(40, Math.abs(p.curvesWarm));
      colorCurves.shadowsDensity = p.shadowsDensity;
    }
    return key;
  };

  const applyGraphicsProfile = (patch = {}) => {
    if (!patch || typeof patch !== "object") return { ...graphicsProfile };
    if (typeof patch.lightingPreset === "string" && patch.lightingPreset !== graphicsProfile.lightingPreset) {
      setLightingPreset(patch.lightingPreset);
    }
    if (Number.isFinite(patch.exposure)) {
      graphicsProfile.exposure = Math.max(0.72, Math.min(1.75, patch.exposure));
      scene.imageProcessingConfiguration.exposure = graphicsProfile.exposure;
    }
    if (Number.isFinite(patch.contrast)) {
      graphicsProfile.contrast = Math.max(0.80, Math.min(1.60, patch.contrast));
      scene.imageProcessingConfiguration.contrast = graphicsProfile.contrast;
    }
    if (Number.isFinite(patch.keyIntensity)) {
      graphicsProfile.keyIntensity = Math.max(0.8, Math.min(4.5, patch.keyIntensity));
      keyLight.intensity = graphicsProfile.keyIntensity;
    }
    if (Number.isFinite(patch.rimIntensity)) {
      graphicsProfile.rimIntensity = Math.max(0.4, Math.min(4.5, patch.rimIntensity));
      rimLight.intensity = graphicsProfile.rimIntensity;
    }
    if (Number.isFinite(patch.hairGloss)) {
      graphicsProfile.hairGloss = Math.max(0.25, Math.min(1.60, patch.hairGloss));
      if (uniformState.optics) uniformState.optics.w = graphicsProfile.hairGloss / 0.86;
      for (const hm of matInfo.hairMaterials || []) {
        if (hm.anisotropy) hm.anisotropy.intensity = Math.min(1.0, 0.45 + graphicsProfile.hairGloss * 0.25);
      }
    }
    if (Number.isFinite(patch.eyeWetness)) {
      graphicsProfile.eyeWetness = Math.max(0.08, Math.min(0.80, patch.eyeWetness));
      for (const em of matInfo.eyeMaterials || []) {
        if (em.clearCoat) em.clearCoat.intensity = graphicsProfile.eyeWetness;
      }
    }
    if (Number.isFinite(patch.skinRoughness) && skinMat) {
      graphicsProfile.skinRoughness = Math.max(0.35, Math.min(0.95, patch.skinRoughness));
      skinMat.roughness = graphicsProfile.skinRoughness;
    }
    if (Number.isFinite(patch.skinCoat) && skinMat?.clearCoat) {
      graphicsProfile.skinCoat = Math.max(0.0, Math.min(0.65, patch.skinCoat));
      skinMat.clearCoat.intensity = graphicsProfile.skinCoat;
    }
    if (typeof patch.particlesEnabled === "boolean" && dustParticles) {
      graphicsProfile.particlesEnabled = patch.particlesEnabled;
      if (patch.particlesEnabled) dustParticles.start();
      else dustParticles.stop();
    }
    return { ...graphicsProfile };
  };

  return {
    engine,
    scene,
    camera,
    backendName,
    biomech,
    havok,
    wardrobe,
    matInfo,
    uniformState,
    setCameraView,
    setLightingPreset,
    applyGraphicsProfile,
    getGraphicsProfile: () => ({ ...graphicsProfile }),
    setLookMode: (mode) => {
      uniformState.setLookMode(mode);
    },
    setBackdropMode: (mode) => {
      backdropMode = mode === "gallery" ? "gallery" : "atelier";
      if (backdropMode === "gallery") {
        scene.clearColor = new Color4(0.84, 0.815, 0.78, 1.0);
        scene.ambientColor = new Color3(0.16, 0.14, 0.13);
        plinthMat.albedoColor = new Color3(0.76, 0.73, 0.69);
        hemi.intensity = 0.56;
        scene.environmentIntensity = 0.74;
      } else {
        scene.clearColor = new Color4(0.105, 0.098, 0.108, 1.0);
        scene.ambientColor = new Color3(0.08, 0.072, 0.068);
        plinthMat.albedoColor = new Color3(0.15, 0.142, 0.155);
        hemi.intensity = LIGHTING_VFX_PRESETS[graphicsProfile.lightingPreset]?.hemiIntensity ?? 0.40;
        scene.environmentIntensity = 0.66;
      }
      return backdropMode;
    },
    setOilGlow: (on) => {
      oilGlowActive = Boolean(on);
      if (uniformState.markVal) uniformState.markVal.y = oilGlowActive ? 1.0 : 0.0;
      if (skinMat?.clearCoat) {
        skinMat.clearCoat.intensity = oilGlowActive ? 0.42 : 0.06;
        skinMat.clearCoat.roughness = oilGlowActive ? 0.14 : 0.30;
      }
      graphicsProfile.skinCoat = oilGlowActive ? 0.42 : 0.06;
      if (skinMat?.bumpTexture) {
        skinMat.bumpTexture.level = oilGlowActive ? 1.42 : 1.20;
      }
      return oilGlowActive;
    },
    setWireframeOverlay: (on) => {
      wireframeEnabled = Boolean(on);
      for (const m of scene.meshes) {
        const nm = m.name || "";
        if (m.material && (nm === "Fitted body" || nm.toLowerCase().includes("skinfit") || nm.startsWith("Boutique_"))) {
          m.material.wireframe = wireframeEnabled;
        }
      }
      if (wardrobe.skirtSim?.mesh?.material) {
        wardrobe.skirtSim.mesh.material.wireframe = wireframeEnabled;
      }
      return wireframeEnabled;
    },
    setInteractionMode: (mode) => {
      interactionMode = mode;
      canvas.classList.toggle("mode-touch", mode === "touch");
      canvas.classList.toggle("mode-orbit", mode === "orbit");
    },
    toggleInspector,
    togglePhysicsDebug,
    dispose: () => {
      if (watchdogTimer) clearTimeout(watchdogTimer);
      dustParticles?.dispose();
      window.removeEventListener("resize", onResize);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      inspectorToken?.dispose();
      scene.dispose();
      engine.dispose();
    },
  };
}
