import "@babylonjs/loaders/glTF";
import {
  ArcRotateCamera,
  Color3,
  Color4,
  Constants,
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

const CAMERA_PRESETS = {
  front: { alpha: Math.PI * 0.5, beta: 1.42, radius: 2.88, target: [0, 0.85, 0] },
  side: { alpha: 0.14, beta: 1.44, radius: 2.72, target: [0, 0.85, 0] },
  back: { alpha: -Math.PI * 0.5, beta: 1.42, radius: 2.72, target: [0, 0.85, 0] },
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

        // Warm editorial studio gradient + overhead softbox + front catchlight window
        const up = Math.max(0, ny * 0.5 + 0.5);
        let r = 135 + up * 90;
        let g = 128 + up * 88;
        let b = 122 + up * 86;

        // Overhead studio softbox (+Y slightly forward)
        if (ny > 0.55 && Math.abs(nx) < 0.55) {
          r += 48;
          g += 46;
          b += 40;
        }
        // Key studio strip (+Z, slightly right) for luminous skin & eye reflections
        if (nz > 0.62 && nx > -0.15 && nx < 0.68 && ny > -0.1 && ny < 0.72) {
          r += 54;
          g += 50;
          b += 44;
        }
        // Cool studio sky rim (-Z)
        if (nz < -0.58 && ny > 0.05) {
          r += 18;
          g += 28;
          b += 46;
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
  return cube;
}

export async function createBabylonNilaStudio(canvas, hooks = {}) {
  const { onProgress, onTelemetry, onTouch } = hooks;
  onProgress?.(6, "Detecting WebGPU / WebGL2 hardware backend...");

  let engine;
  let backendName = "WebGL2";
  try {
    const webgpuOk = await WebGPUEngine.IsSupportedAsync;
    if (webgpuOk) {
      engine = new WebGPUEngine(canvas, {
        antialias: true,
        powerPreference: "high-performance",
        adaptToDeviceRatio: true,
      });
      await engine.initAsync();
      backendName = "WebGPU (WGSL)";
    }
  } catch {
    engine = null;
  }

  if (!engine) {
    engine = new Engine(canvas, true, {
      preserveDrawingBuffer: true,
      stencil: true,
      powerPreference: "high-performance",
      adaptToDeviceRatio: true,
    });
    backendName = `WebGL2 (${engine.getGlInfo().renderer.slice(0, 38)})`;
  }

  const isSoftwareGpu = /SwiftShader|llvmpipe|Software/i.test(backendName);
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  scene.clearColor = new Color4(0.955, 0.942, 0.916, 1.0);
  scene.ambientColor = new Color3(0.24, 0.21, 0.19);
  scene.imageProcessingConfiguration.toneMappingEnabled = true;
  scene.imageProcessingConfiguration.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
  scene.imageProcessingConfiguration.exposure = 1.06;
  scene.imageProcessingConfiguration.contrast = 1.08;

  // Instant local PBR IBL studio softbox cube (zero CDN requests)
  scene.environmentTexture = createStudioEnvironmentCube(scene);
  scene.environmentIntensity = 0.85;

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
  hemi.intensity = 0.82;
  hemi.diffuse = new Color3(1.0, 0.97, 0.93);
  hemi.groundColor = new Color3(0.76, 0.62, 0.54);

  const keyLight = new DirectionalLight("KeySoftbox", new Vector3(-0.55, -0.78, -0.72).normalize(), scene);
  keyLight.position = new Vector3(1.6, 2.7, 2.3);
  keyLight.intensity = 2.25;
  keyLight.diffuse = new Color3(1.0, 0.955, 0.90);

  const rimLight = new DirectionalLight("RimHalo", new Vector3(0.45, -0.35, 0.82).normalize(), scene);
  rimLight.position = new Vector3(-1.5, 2.3, -2.1);
  rimLight.intensity = 1.85;
  rimLight.diffuse = new Color3(0.86, 0.92, 1.0);

  const catchLight = new SpotLight(
    "EyeCatchlight",
    new Vector3(0.18, 1.72, 1.45),
    new Vector3(-0.12, -0.15, -1.0).normalize(),
    Math.PI * 0.35,
    4,
    scene
  );
  catchLight.intensity = 1.15;
  catchLight.diffuse = new Color3(1.0, 0.98, 0.96);

  const shadowGen = new ShadowGenerator(isSoftwareGpu ? 1024 : 2048, keyLight);
  shadowGen.usePercentageCloserFiltering = !isSoftwareGpu;
  shadowGen.filteringQuality = isSoftwareGpu ? ShadowGenerator.QUALITY_LOW : ShadowGenerator.QUALITY_HIGH;
  shadowGen.bias = 0.0005;
  shadowGen.normalBias = 0.014;

  // Ground travertine studio plinth
  const plinth = MeshBuilder.CreateDisc("StudioFloor", { radius: 2.8, tessellation: 72 }, scene);
  plinth.rotation.x = -Math.PI * 0.5;
  plinth.position.y = -0.002;
  const plinthMat = new PBRMaterial("StudioFloorMat", scene);
  plinthMat.albedoColor = new Color3(0.90, 0.875, 0.835);
  plinthMat.roughness = 0.88;
  plinthMat.metallic = 0.0;
  plinth.material = plinthMat;
  plinth.receiveShadows = true;
  plinth.isPickable = false;

  // Full MSAA/Bloom on GPU; lean crisp AA on SwiftShader CPU fallback
  if (!isSoftwareGpu) {
    const pipeline = new DefaultRenderingPipeline("StudioPipeline", true, scene, [camera]);
    pipeline.samples = 4;
    pipeline.fxaaEnabled = true;
    pipeline.bloomEnabled = true;
    pipeline.bloomThreshold = 0.88;
    pipeline.bloomWeight = 0.14;
    pipeline.bloomKernel = 42;
  }

  onProgress?.(20, "Loading Nila 4K GLB, 75 morphs & Skin-Fit activewear...");
  const result = await SceneLoader.ImportMeshAsync("", "/models/", "nila.glb", scene, (evt) => {
    if (evt.lengthComputable) {
      const pct = 20 + Math.round((evt.loaded / evt.total) * 58);
      onProgress?.(pct, "Downloading 4K skin maps, central heterochromia & skinfit layer...");
    }
  });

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
  const matInfo = configureNilaMaterials(scene, result.meshes, uniformState, !isSoftwareGpu);
  const bodyMesh = result.meshes.find(
    (m) => m.morphTargetManager && m.morphTargetManager.numTargets >= 60 && m.name.toLowerCase().includes("fitted")
  ) || result.meshes.find((m) => m.morphTargetManager && m.morphTargetManager.numTargets >= 60);

  const skeleton = result.skeletons[0] || null;
  const biomech = new NilaBiomechanicsController(skeleton, result.meshes, uniformState);
  biomech.setRootNode(rootContainer);

  onProgress?.(91, "Initializing Havok WASM Physics & 6DoF Soft-Tissue Springs...");
  const havok = new HavokBiomechPhysics(scene, biomech, uniformState);
  await havok.init();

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
    biomech.update(dt, elapsed, phys);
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
      });
    }

    scene.render();
  });

  const onResize = () => engine.resize();
  window.addEventListener("resize", onResize);

  onProgress?.(100, "Babylon Studio & Havok Physics Ready");

  const skinMat = matInfo.byName.get("Fitted body")?.material || null;
  let oilGlowActive = false;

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
    setOilGlow: (on) => {
      oilGlowActive = Boolean(on);
      if (uniformState.markVal) uniformState.markVal.y = oilGlowActive ? 1.0 : 0.0;
      if (skinMat?.clearCoat) {
        skinMat.clearCoat.intensity = oilGlowActive ? 0.52 : 0.16;
        skinMat.clearCoat.roughness = oilGlowActive ? 0.13 : 0.34;
      }
      if (skinMat?.bumpTexture) {
        skinMat.bumpTexture.level = oilGlowActive ? 1.48 : 1.22;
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
