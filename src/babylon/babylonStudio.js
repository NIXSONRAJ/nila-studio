import "@babylonjs/loaders/glTF";
import {
  ArcRotateCamera,
  Color3,
  Color4,
  Constants,
  CubeMapToSphericalPolynomialTools,
  DefaultRenderingPipeline,
  DirectionalLight,
  Engine,
  HemisphericLight,
  ImageProcessingConfiguration,
  MeshBuilder,
  PBRMaterial,
  PhysicsViewer,
  RawCubeTexture,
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

  const isSoftwareGpu = isSoftwareWebGpu || /SwiftShader|llvmpipe|Software|Microsoft Basic Render/i.test(backendName);
  const enableHighEffects = forcePrePass || !isSoftwareGpu;
  const allowMultiMrtPrePass = enableHighEffects && (!isWebGpu || colorBytesLimit >= 48);
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  // Sculpted Atelier charcoal studio backdrop for maximum skin SSS luminosity, hair rim halo & editorial depth
  scene.clearColor = new Color4(0.105, 0.098, 0.108, 1.0);
  scene.ambientColor = new Color3(0.08, 0.072, 0.068);
  scene.imageProcessingConfiguration.toneMappingEnabled = true;
  scene.imageProcessingConfiguration.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
  scene.imageProcessingConfiguration.exposure = 1.14;
  scene.imageProcessingConfiguration.contrast = 1.14;

  // Instant local high-contrast PBR IBL studio softbox cube (zero CDN requests)
  scene.environmentTexture = createStudioEnvironmentCube(scene);
  scene.environmentIntensity = 0.62;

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
  hemi.intensity = 0.38;
  hemi.diffuse = new Color3(0.92, 0.94, 0.98);
  hemi.groundColor = new Color3(0.36, 0.26, 0.22);

  const keyLight = new DirectionalLight("KeySoftbox", new Vector3(-0.42, -0.62, -0.78).normalize(), scene);
  keyLight.position = new Vector3(1.5, 2.55, 2.05);
  keyLight.intensity = 2.55;
  keyLight.diffuse = new Color3(1.0, 0.945, 0.875);

  const rimLight = new DirectionalLight("RimHalo", new Vector3(0.48, -0.32, 0.82).normalize(), scene);
  rimLight.position = new Vector3(-1.35, 2.35, -2.0);
  rimLight.intensity = 2.25;
  rimLight.diffuse = new Color3(0.84, 0.90, 1.0);

  const fillLight = new DirectionalLight("CoolSideFill", new Vector3(0.75, -0.18, -0.45).normalize(), scene);
  fillLight.position = new Vector3(-1.6, 1.5, 1.1);
  fillLight.intensity = 0.62;
  fillLight.diffuse = new Color3(0.82, 0.88, 0.98);

  const catchLight = new SpotLight(
    "EyeCatchlight",
    new Vector3(0.16, 1.69, 1.25),
    new Vector3(-0.11, -0.12, -1.0).normalize(),
    Math.PI * 0.28,
    6,
    scene
  );
  catchLight.intensity = 0.95;
  catchLight.diffuse = new Color3(1.0, 0.98, 0.96);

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

  // Full MSAA/Bloom on GPU (or forced PrePass test); lean crisp AA on SwiftShader CPU fallback
  if (enableHighEffects) {
    try {
      const pipeline = new DefaultRenderingPipeline("StudioPipeline", true, scene, [camera]);
      pipeline.samples = 4;
      pipeline.fxaaEnabled = true;
      pipeline.bloomEnabled = true;
      pipeline.bloomThreshold = 0.90;
      pipeline.bloomWeight = 0.12;
      pipeline.bloomKernel = 36;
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

  const [result, natupyBundle] = await Promise.all([
    SceneLoader.ImportMeshAsync("", modelRootUrl, "nila.glb", scene, (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        const pct = 20 + Math.round((evt.loaded / evt.total) * 58);
        onProgress?.(pct, "Downloading 4K skin maps, central heterochromia & skinfit layer...");
      }
    }),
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

  const onResize = () => engine.resize();
  window.addEventListener("resize", onResize);

  onProgress?.(100, "Babylon Studio & Havok Physics Ready");

  const skinMat = matInfo.byName.get("Fitted body")?.material || null;
  let oilGlowActive = false;
  let backdropMode = "atelier";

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
        hemi.intensity = 0.38;
        scene.environmentIntensity = 0.62;
      }
      return backdropMode;
    },
    setOilGlow: (on) => {
      oilGlowActive = Boolean(on);
      if (uniformState.markVal) uniformState.markVal.y = oilGlowActive ? 1.0 : 0.0;
      if (skinMat?.clearCoat) {
        skinMat.clearCoat.intensity = oilGlowActive ? 0.46 : 0.0;
        skinMat.clearCoat.roughness = oilGlowActive ? 0.14 : 0.38;
      }
      if (skinMat?.bumpTexture) {
        skinMat.bumpTexture.level = oilGlowActive ? 1.38 : 1.05;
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
      window.removeEventListener("resize", onResize);
      inspectorToken?.dispose();
      scene.dispose();
      engine.dispose();
    },
  };
}
