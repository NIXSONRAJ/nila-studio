import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import { upgradeCharacterMaterials } from './character/skinShader.js';
import { BoneRigController } from './character/boneRig.js';
import { MorphSystem } from './character/morphSystem.js';
import { HairDynamics } from './character/hairPhysics.js';
import { RapierPhysicsWorld } from './physics/rapierWorld.js';
import { GARMENT_ITEMS, SWATCH_PALETTE, WardrobeManager } from './garments/garmentCatalog.js';

const CAMERA_PRESETS = {
  front: { pos: [0, 0.94, 3.52], target: [0, 0.80, 0] },
  side: { pos: [3.35, 0.94, 0.15], target: [0, 0.80, -0.02] },
  back: { pos: [0, 0.94, -3.52], target: [0, 0.80, 0] },
  face: { pos: [0.10, 1.54, 0.56], target: [0, 1.52, 0.03] },
  hips: { pos: [0.68, 0.82, 1.38], target: [0, 0.78, -0.02] },
};

const LIGHTING_PRESETS = {
  editorial: { key: 2.05, fill: 0.52, rim: 2.1, keyColor: '#fff4e8', rimColor: '#ffd7be', keyPos: [1.9, 2.5, 1.85] },
  sunlit: { key: 2.45, fill: 0.78, rim: 1.4, keyColor: '#fff0d6', rimColor: '#fff8ee', keyPos: [2.2, 3.0, 1.7] },
  boutique: { key: 1.85, fill: 0.95, rim: 1.55, keyColor: '#ffffff', rimColor: '#e8effa', keyPos: [0.9, 2.2, 2.4] },
  rim: { key: 1.35, fill: 0.42, rim: 3.4, keyColor: '#ffe9d6', rimColor: '#fff1de', keyPos: [1.4, 2.3, 1.8] },
};

class NilaAtelierApp {
  constructor() {
    this.canvas = document.getElementById('studio-canvas');
    this.stageEl = document.getElementById('viewport-stage');
    this.loadingEl = document.getElementById('loading-overlay');
    this.loadingSub = document.getElementById('loading-sub');
    this.loadingProg = document.getElementById('loading-progress');
    this.touchReadout = document.getElementById('touch-readout');

    this.interactMode = 'touch';
    this.activePose = 'editorial';
    this.turntableActive = false;
    this.poseClock = 0;

    this.characterRoot = null;
    this.bodyMesh = null;
    this.rig = null;
    this.morphs = null;
    this.hair = null;
    this.rapier = null;
    this.wardrobe = null;
    this.skinControl = null;

    this.ikHandlesGroup = new THREE.Group();
    this.ikHandles = [];
    this.activeGrab = null; // { kind: 'cloth'|'ik'|'skin', sim?, ikKey?, plane: THREE.Plane }

    this.raycaster = new THREE.Raycaster();
    this.pointerNdc = new THREE.Vector2();
    this.lastTime = performance.now();
    this.uiTick = 0;
  }

  async init() {
    await this._initRendererAndScene();
    this._setupUI();
    await this._loadCharacter('/models/nila.glb');
    this._animate();
  }

  async _initRendererAndScene() {
    const w = this.stageEl.clientWidth || window.innerWidth;
    const h = this.stageEl.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGPURenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.renderer.shadowMap.enabled = true;

    await this.renderer.init();
    const backendName = this.renderer.backend?.isWebGPUBackend ? 'WebGPU Active' : 'WebGL2 Fallback';
    document.getElementById('renderer-mode-text').textContent = backendName;

    this.scene = new THREE.Scene();

    // Neutral studio IBL environment
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environment = envTex;
      this.scene.environmentIntensity = 0.28;
    } catch {
      // Safe fallback if PMREM unavailable on software context
    }

    this.camera = new THREE.PerspectiveCamera(34, w / h, 0.05, 30);
    this.camera.position.set(...CAMERA_PRESETS.front.pos);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.target.set(...CAMERA_PRESETS.front.target);
    this.controls.minDistance = 0.35;
    this.controls.maxDistance = 5.5;
    this.controls.maxPolarAngle = Math.PI * 0.54;
    this._syncPointerMode();

    // Architectural studio pedestal & soft shadow floor
    const floorGeo = new THREE.CircleGeometry(2.6, 64);
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#dad2c5',
      roughness: 0.9,
      metalness: 0.02,
    });
    this.floorMesh = new THREE.Mesh(floorGeo, floorMat);
    this.floorMesh.rotation.x = -Math.PI / 2;
    this.floorMesh.receiveShadow = true;
    this.scene.add(this.floorMesh);

    const ringGeo = new THREE.RingGeometry(0.68, 0.70, 64);
    const ringMat = new THREE.MeshBasicMaterial({ color: '#b7ae9f', side: THREE.DoubleSide });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.002;
    this.scene.add(ring);

    // 3-Point Editorial Lighting (Softbox Key + Soft Fill + Hair/Vellus Rim Halo)
    this.hemiLight = new THREE.HemisphereLight('#fffaf2', '#b9ad9b', 0.44);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight('#fff4e8', 2.05);
    this.keyLight.position.set(1.9, 2.5, 1.85);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 0.5;
    this.keyLight.shadow.camera.far = 8;
    this.keyLight.shadow.camera.left = -1.4;
    this.keyLight.shadow.camera.right = 1.4;
    this.keyLight.shadow.camera.top = 2.2;
    this.keyLight.shadow.camera.bottom = -0.2;
    this.keyLight.shadow.bias = -0.0005;
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight('#eef2ff', 0.52);
    this.fillLight.position.set(-2.0, 1.5, 1.4);
    this.scene.add(this.fillLight);

    this.rimLight = new THREE.DirectionalLight('#ffd7be', 2.1);
    this.rimLight.position.set(-0.8, 2.3, -2.4);
    this.scene.add(this.rimLight);

    this.scene.add(this.ikHandlesGroup);
    this.ikHandlesGroup.visible = false;

    window.addEventListener('resize', () => this._onResize());
    this._bindCanvasPointerEvents();
  }

  async _loadCharacter(url) {
    this.loadingEl.classList.remove('is-hidden');
    this.loadingProg.value = 25;
    this.loadingSub.textContent = 'Streaming 4K skin & 52-bone Humanoit GLB…';

    if (this.characterRoot) {
      this.scene.remove(this.characterRoot);
    }
    if (this.wardrobe) {
      this.wardrobe.dispose?.();
    }
    if (this.rapier?.debugGroup) {
      this.scene.remove(this.rapier.debugGroup);
    }

    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(url, (ev) => {
      if (ev.total) {
        this.loadingProg.value = Math.min(82, 20 + Math.round((ev.loaded / ev.total) * 62));
      }
    });

    this.loadingSub.textContent = 'Binding TSL dermal shaders, Rapier colliders & XPBD cloth…';
    this.loadingProg.value = 88;

    this.characterRoot = gltf.scene;
    this.scene.add(this.characterRoot);
    this.bodyMesh = null;
    let maxHeight = 0;

    let foundExact = false;
    this.characterRoot.traverse((obj) => {
      if (obj.isMesh) {
        obj.frustumCulled = false;
        const normName = obj.name.toLowerCase().replace(/[_-]+/g, ' ');
        if (normName.includes('fitted body')) {
          this.bodyMesh = obj;
          foundExact = true;
        } else if (!foundExact && obj.isSkinnedMesh) {
          obj.geometry.computeBoundingBox();
          const h = obj.geometry.boundingBox
            ? obj.geometry.boundingBox.max.y - obj.geometry.boundingBox.min.y
            : 0;
          if (h > maxHeight) {
            maxHeight = h;
            this.bodyMesh = obj;
          }
        }
      }
    });

    this.skinControl = upgradeCharacterMaterials(this.characterRoot);
    this.rig = new BoneRigController(this.characterRoot);
    this.morphs = new MorphSystem(this.characterRoot, this.rig, this.skinControl.softBodyUniforms);
    this.hair = new HairDynamics(this.characterRoot, this.rig);

    this.rapier = new RapierPhysicsWorld();
    await this.rapier.init(this.rig);
    this.scene.add(this.rapier.debugGroup);

    this.wardrobe = new WardrobeManager(
      this.scene,
      this.bodyMesh,
      this.rig,
      this.morphs,
      this.rapier,
      this.skinControl.softBodyUniforms
    );
    this.wardrobe.applyLook('editorial');
    this._renderGarmentCatalog();
    this._setupIKHandles();

    this.loadingProg.value = 100;
    this.loadingEl.classList.add('is-hidden');
    this._refreshMetricsUI();
  }

  _setupIKHandles() {
    this.ikHandlesGroup.clear();
    this.ikHandles = [];
    const sphereGeo = new THREE.SphereGeometry(0.036, 16, 16);
    const defs = [
      { key: 'leftHand', bone: 'mixamorigLeftHand', color: '#8f4733', label: 'Left Hand IK' },
      { key: 'rightHand', bone: 'mixamorigRightHand', color: '#8f4733', label: 'Right Hand IK' },
      { key: 'leftFoot', bone: 'mixamorigLeftFoot', color: '#2b7a53', label: 'Left Foot IK' },
      { key: 'rightFoot', bone: 'mixamorigRightFoot', color: '#2b7a53', label: 'Right Foot IK' },
    ];
    for (const d of defs) {
      const mat = new THREE.MeshStandardMaterial({
        color: d.color,
        emissive: d.color,
        emissiveIntensity: 0.35,
        roughness: 0.3,
      });
      const mesh = new THREE.Mesh(sphereGeo, mat);
      mesh.userData = { ikKey: d.key, label: d.label };
      this.rig.getBoneWorldPosition(d.bone, mesh.position);
      this.rig.ikTargets[d.key].copy(mesh.position);
      this.ikHandlesGroup.add(mesh);
      this.ikHandles.push({ ...d, mesh });
    }
  }

  _syncPointerMode() {
    this.canvas.classList.remove('mode-touch', 'mode-ik');
    if (this.interactMode === 'touch') {
      this.canvas.classList.add('mode-touch');
      this.controls.mouseButtons = {
        LEFT: null,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.ROTATE,
      };
      if (this.rig) this.rig.ikEnabled = false;
      this.ikHandlesGroup.visible = false;
    } else if (this.interactMode === 'ik') {
      this.canvas.classList.add('mode-ik');
      this.controls.mouseButtons = {
        LEFT: null,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.ROTATE,
      };
      if (this.rig) {
        this.rig.ikEnabled = true;
        for (const h of this.ikHandles) {
          this.rig.getBoneWorldPosition(h.bone, h.mesh.position);
          this.rig.ikTargets[h.key].copy(h.mesh.position);
        }
      }
      this.ikHandlesGroup.visible = true;
    } else {
      this.controls.mouseButtons = {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.PAN,
      };
      if (this.rig) this.rig.ikEnabled = false;
      this.ikHandlesGroup.visible = false;
    }
  }

  _bindCanvasPointerEvents() {
    const updateNdc = (ev) => {
      const rect = this.canvas.getBoundingClientRect();
      this.pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    };

    const showReadout = (txt) => {
      this.touchReadout.textContent = txt;
      this.touchReadout.hidden = false;
      clearTimeout(this._readoutTimer);
      this._readoutTimer = setTimeout(() => {
        this.touchReadout.hidden = true;
      }, 2400);
    };

    this.canvas.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0 || !this.wardrobe) return;
      if (this.interactMode === 'orbit') return;

      updateNdc(ev);

      if (this.interactMode === 'ik') {
        const hits = this.raycaster.intersectObjects(this.ikHandles.map((h) => h.mesh), false);
        if (hits.length > 0) {
          const hit = hits[0];
          const camDir = new THREE.Vector3();
          this.camera.getWorldDirection(camDir);
          const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camDir.negate(), hit.point);
          this.activeGrab = { kind: 'ik', ikKey: hit.object.userData.ikKey, mesh: hit.object, plane };
          this.canvas.setPointerCapture(ev.pointerId);
          showReadout(`IK Active · Dragging ${hit.object.userData.label}`);
        }
        return;
      }

      // Touch & Pull Cloth mode: test cloth meshes first, then body/fitted garments
      const clothEntries = this.wardrobe.getActiveClothMeshes();
      const clothHits = this.raycaster.intersectObjects(clothEntries.map((c) => c.mesh), false);
      if (clothHits.length > 0) {
        const hit = clothHits[0];
        const entry = clothEntries.find((c) => c.mesh === hit.object);
        if (entry && entry.sim.startGrab(hit.point)) {
          const camDir = new THREE.Vector3();
          this.camera.getWorldDirection(camDir);
          const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camDir.negate(), hit.point);
          this.activeGrab = { kind: 'cloth', sim: entry.sim, item: entry.item, plane };
          this.canvas.setPointerCapture(ev.pointerId);
          showReadout(`Cloth Pinch · Pulling ${entry.item.name}`);
          return;
        }
      }

      // Check fitted garments + body mesh for touch soft-tissue reaction & hair sway
      const touchTargets = [this.bodyMesh, ...this.wardrobe.getVisibleGarmentMeshes()].filter(Boolean);
      const bodyHits = this.raycaster.intersectObjects(touchTargets, false);
      if (bodyHits.length > 0) {
        const hit = bodyHits[0];
        const p = hit.point;
        const hScale = this.morphs.bodyParams.heightCm / 164.3;
        const yNorm = p.y / hScale;
        const worldNormal = hit.face?.normal
          ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize()
          : this.camera.position.clone().sub(p).normalize();

        let zone = 'body';
        let note = 'Soft-tissue contact ripple';
        if (yNorm > 1.43) {
          zone = yNorm > 1.49 && Math.abs(p.x) < 0.085 && p.z > 0.02 ? 'face' : 'hair';
          if (zone === 'hair') {
            this.hair.addTouchImpulse(new THREE.Vector3((Math.random() - 0.5) * 0.45, 0.12, 0.28));
            note = 'Hair & crown contact · Wave inertia impulse';
          } else {
            note = 'Cheek & facial soft-tissue · Localized press & rebound';
          }
        } else if (yNorm > 1.12 && p.z > 0.02) {
          zone = 'chest';
          const sup = this.wardrobe.equippedIds.has('sports_bra') ? 'Sports Bra (86% lift stability)' : 'Unpadded / Natural drape bounce';
          note = `Chest Soft-Tissue · ${sup}`;
        } else if (yNorm >= 0.72 && yNorm <= 0.96) {
          zone = 'glute';
          const sup = this.wardrobe.equippedIds.has('leggings') ? 'Compression Leggings lift' : 'Glute-to-thigh soft rebound';
          note = `Hip / Glute Soft-Tissue · ${sup}`;
        } else if (yNorm < 0.72) {
          zone = 'thigh';
          note = 'Thigh Soft-Tissue · Elastic muscle rebound';
        }

        this.morphs.startSkinTouch(p, worldNormal, zone);
        const camDir = new THREE.Vector3();
        this.camera.getWorldDirection(camDir);
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camDir.negate(), p);
        this.activeGrab = {
          kind: 'skin',
          zone,
          note,
          startPoint: p.clone(),
          plane,
        };
        try {
          this.canvas.setPointerCapture(ev.pointerId);
        } catch {
          // Ignore in synthetic events
        }
        showReadout(note);
      }
    });

    this.canvas.addEventListener('pointermove', (ev) => {
      if (!this.activeGrab) return;
      updateNdc(ev);
      const targetPt = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(this.activeGrab.plane, targetPt)) {
        if (this.activeGrab.kind === 'cloth') {
          this.activeGrab.sim.moveGrab(targetPt);
          const strainPct = Math.round(this.activeGrab.sim.meanStrain * 320);
          showReadout(`Cloth Stretch · ${this.activeGrab.item.name} (${strainPct}% strain)`);
        } else if (this.activeGrab.kind === 'ik') {
          this.rig.ikTargets[this.activeGrab.ikKey].copy(targetPt);
          this.activeGrab.mesh.position.copy(targetPt);
        } else if (this.activeGrab.kind === 'skin') {
          const dragDelta = targetPt.clone().sub(this.activeGrab.startPoint);
          this.morphs.moveSkinTouch(dragDelta);
          const dispMm = Math.round(dragDelta.length() * 1000);
          showReadout(`${this.activeGrab.note} (${Math.min(42, dispMm)} mm pull)`);
        }
      }
    });

    const endGrab = () => {
      if (this.activeGrab?.kind === 'cloth') {
        this.activeGrab.sim.endGrab();
      } else if (this.activeGrab?.kind === 'skin') {
        this.morphs?.endSkinTouch();
      }
      this.activeGrab = null;
    };
    this.canvas.addEventListener('pointerup', endGrab);
    this.canvas.addEventListener('pointercancel', endGrab);
  }

  _setupUI() {
    // 1. Accessible Tabs with arrow key & beforematch support (Modern Web Guidance)
    const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
    const panels = Array.from(document.querySelectorAll('[role="tabpanel"]'));

    const selectTab = (tab) => {
      for (const t of tabs) {
        const active = t === tab;
        t.setAttribute('aria-selected', String(active));
        t.toggleAttribute('focusgroupstart', active);
      }
      for (const p of panels) {
        const match = p.getAttribute('aria-labelledby') === tab.id;
        if (match) {
          p.removeAttribute('hidden');
          p.setAttribute('tabindex', '0');
        } else {
          p.setAttribute('hidden', 'until-found');
          p.removeAttribute('tabindex');
        }
      }
    };

    tabs.forEach((t, idx) => {
      t.addEventListener('click', () => selectTab(t));
      t.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight') {
          const nxt = tabs[(idx + 1) % tabs.length];
          nxt.focus();
          selectTab(nxt);
        } else if (e.key === 'ArrowLeft') {
          const prev = tabs[(idx - 1 + tabs.length) % tabs.length];
          prev.focus();
          selectTab(prev);
        }
      });
    });

    panels.forEach((p) => {
      p.addEventListener('beforematch', () => {
        const tab = document.getElementById(p.getAttribute('aria-labelledby'));
        if (tab) selectTab(tab);
      });
    });

    // 2. Pointer Mode & Camera Presets
    document.querySelectorAll('[data-interact]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.interactMode = btn.dataset.interact;
        document.querySelectorAll('[data-interact]').forEach((b) => {
          const active = b === btn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-pressed', String(active));
        });
        this._syncPointerMode();
      });
    });

    document.querySelectorAll('[data-cam]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = CAMERA_PRESETS[btn.dataset.cam];
        if (!preset) return;
        this.camera.position.set(...preset.pos);
        this.controls.target.set(...preset.target);
        this.controls.update();
      });
    });

    // 3. Header Actions
    const btnTurn = document.getElementById('btn-turntable');
    btnTurn.addEventListener('click', () => {
      this.turntableActive = !this.turntableActive;
      btnTurn.setAttribute('aria-pressed', String(this.turntableActive));
      this.controls.autoRotate = this.turntableActive;
      this.controls.autoRotateSpeed = 2.4;
    });

    document.getElementById('btn-export-pose').addEventListener('click', () => {
      this.activePose = 'editorial';
      this.rig.manualJointOffsets = { headPitch: 0, headYaw: 0, spineFlex: 0, armRaise: 0, kneeBend: 0, fingerCurl: 0.14 };
      document.querySelectorAll('.pose-pill').forEach((p) => p.classList.toggle('is-active', p.dataset.pose === 'editorial'));
      this.wardrobe?.resetAllCloth();
    });

    document.getElementById('glb-file-input').addEventListener('change', (ev) => {
      const file = ev.target.files?.[0];
      if (!file) return;
      const objUrl = URL.createObjectURL(file);
      this._loadCharacter(objUrl);
    });

    // 4. Pose Dock & Hair/Physics Quick Toggles
    document.querySelectorAll('.pose-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activePose = btn.dataset.pose;
        document.querySelectorAll('.pose-pill').forEach((b) => b.classList.toggle('is-active', b === btn));
      });
    });

    document.getElementById('toggle-wind').addEventListener('change', (e) => {
      if (this.wardrobe) this.wardrobe.windEnabled = e.target.checked;
    });

    document.getElementById('toggle-jiggle').addEventListener('change', (e) => {
      if (this.morphs) this.morphs.softTissueEnabled = e.target.checked;
    });

    document.getElementById('toggle-hair-style').addEventListener('change', (e) => {
      this.hair?.setLongWaves(e.target.checked);
    });

    // 5. Look Presets & Swatches
    document.querySelectorAll('[data-look]').forEach((card) => {
      card.addEventListener('click', () => {
        document.querySelectorAll('[data-look]').forEach((c) => c.classList.toggle('is-active', c === card));
        this.wardrobe?.applyLook(card.dataset.look);
        this._renderGarmentCatalog();
        this._refreshMetricsUI();
      });
    });

    const swatchRow = document.getElementById('swatch-row');
    SWATCH_PALETTE.forEach((sw, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch-btn' + (i === 0 ? ' is-active' : '');
      btn.style.backgroundColor = sw.hex;
      btn.setAttribute('aria-label', sw.name);
      btn.title = sw.name;
      btn.addEventListener('click', () => {
        swatchRow.querySelectorAll('.swatch-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
        this.wardrobe?.setActiveColor(sw.hex);
        this._renderGarmentCatalog();
      });
      swatchRow.appendChild(btn);
    });

    this._bindRangeSlider('fabric-stretch', 'fabric-stretch-val', (v) => `${v}%`, (v) => {
      if (this.wardrobe) this.wardrobe.fabricStretch = Number(v);
    });
    this._bindRangeSlider('fabric-weight', 'fabric-weight-val', (v) => `${v}%`, (v) => {
      if (this.wardrobe) this.wardrobe.fabricWeight = Number(v);
    });

    // 6. Body Measurements & Proportions Sliders
    const bodySliderSpecs = [
      { key: 'heightCm', label: 'Height & Stature', min: 154, max: 180, step: 1, val: 166, fmt: (v) => `${v} cm` },
      { key: 'waistPinch', label: 'Front Waist Pinch', min: -0.35, max: 0.90, step: 0.02, val: 0.20, fmt: (v) => `${Math.round(v * 100)}%` },
      { key: 'hipWidth', label: 'Hip & Trochanter Width', min: -0.25, max: 0.90, step: 0.02, val: 0.25, fmt: (v) => `${Math.round(v * 100)}%` },
      { key: 'thighFullness', label: 'Thigh Fullness (Touch)', min: -0.25, max: 0.90, step: 0.02, val: 0.25, fmt: (v) => `${Math.round(v * 100)}%` },
      { key: 'gluteFlow', label: 'Side Glute-to-Thigh Curve', min: -0.25, max: 0.90, step: 0.02, val: 0.25, fmt: (v) => `${Math.round(v * 100)}%` },
      { key: 'bustVolume', label: 'Natural Teardrop Bust', min: -0.30, max: 0.90, step: 0.02, val: 0.15, fmt: (v) => `${Math.round(v * 100)}%` },
      { key: 'shoulders', label: 'Clavicle & Shoulder Breadth', min: -0.35, max: 0.70, step: 0.02, val: 0.0, fmt: (v) => `${Math.round(v * 100)}%` },
      { key: 'muscleTone', label: 'Abdominal & Quad Tone', min: 0.0, max: 1.0, step: 0.02, val: 0.45, fmt: (v) => `${Math.round(v * 100)}%` },
    ];
    this._mountSliders('body-sliders', bodySliderSpecs, (key, val) => {
      if (this.morphs) {
        this.morphs.bodyParams[key] = Number(val);
        this._refreshMetricsUI();
      }
    });

    document.getElementById('btn-reset-body').addEventListener('click', () => {
      if (!this.morphs) return;
      bodySliderSpecs.forEach((s) => {
        this.morphs.bodyParams[s.key] = s.val;
        const input = document.getElementById(`slider-${s.key}`);
        const out = document.getElementById(`out-${s.key}`);
        if (input) {
          input.value = s.val;
          input.dispatchEvent(new Event('input'));
        }
        if (out) out.textContent = s.fmt(s.val);
      });
    });

    // 7. Face, Lips, Tongue & Expressions
    const faceSliderSpecs = [
      { key: 'smile', label: 'Half-Smile / Zygomaticus', min: 0, max: 1, step: 0.02, val: 0.42, fmt: (v) => `${Math.round(v * 100)}%` },
      { key: 'jawOpen', label: 'Jaw Open', min: 0, max: 1, step: 0.02, val: 0.03, fmt: (v) => `${Math.round(v * 100)}%` },
      { key: 'tongueOut', label: 'Tongue Extension (tongueOut)', min: 0, max: 1, step: 0.02, val: 0.0, fmt: (v) => `${Math.round(v * 100)}%` },
      { key: 'pucker', label: 'Lip Pucker', min: 0, max: 1, step: 0.02, val: 0.0, fmt: (v) => `${Math.round(v * 100)}%` },
      { key: 'browRaise', label: 'Inner Brow Lift', min: 0, max: 1, step: 0.02, val: 0.12, fmt: (v) => `${Math.round(v * 100)}%` },
      { key: 'gazeX', label: 'Eye Gaze Horizontal', min: -1, max: 1, step: 0.04, val: 0.0, fmt: (v) => v.toFixed(2) },
      { key: 'gazeY', label: 'Eye Gaze Vertical', min: -1, max: 1, step: 0.04, val: 0.0, fmt: (v) => v.toFixed(2) },
    ];
    this._mountSliders('face-sliders', faceSliderSpecs, (key, val) => {
      if (this.morphs) this.morphs.faceParams[key] = Number(val);
    });

    document.querySelectorAll('[data-expr]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-expr]').forEach((b) => b.classList.toggle('is-active', b === btn));
        this.morphs?.applyExpressionPreset(btn.dataset.expr);
        if (this.morphs) {
          faceSliderSpecs.forEach((s) => {
            const val = this.morphs.faceParams[s.key] ?? s.val;
            const input = document.getElementById(`slider-${s.key}`);
            const out = document.getElementById(`out-${s.key}`);
            if (input) {
              input.value = val;
              const pct = ((val - s.min) / (s.max - s.min)) * 100;
              input.style.setProperty('--slider-progress', `${pct}%`);
            }
            if (out) out.textContent = s.fmt(val);
          });
        }
      });
    });

    // 8. Skin Photophysics & Lighting
    document.querySelectorAll('[data-light]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-light]').forEach((b) => b.classList.toggle('is-active', b === btn));
        const p = LIGHTING_PRESETS[btn.dataset.light];
        if (p) {
          this.keyLight.intensity = p.key;
          this.keyLight.color.set(p.keyColor);
          this.keyLight.position.set(...p.keyPos);
          this.skinControl?.uniforms?.keyLightDir?.value.set(...p.keyPos).normalize();
          this.fillLight.intensity = p.fill;
          this.rimLight.intensity = p.rim;
          this.rimLight.color.set(p.rimColor);
        }
      });
    });

    const skinSliderSpecs = [
      { key: 'sssStrength', label: 'Subsurface Scattering (Blood Glow)', min: 0, max: 0.75, step: 0.02, val: 0.24, fmt: (v) => `${Math.round(v * 100)}%` },
      { key: 'poreStrength', label: 'Micro-Pore Relief Depth', min: 0.1, max: 1.5, step: 0.05, val: 0.45, fmt: (v) => `${v.toFixed(2)}x` },
      { key: 'peachFuzz', label: 'Vellus Peach Fuzz Sheen', min: 0, max: 0.8, step: 0.02, val: 0.24, fmt: (v) => `${Math.round(v * 100)}%` },
      { key: 'sweatSheen', label: 'T-Zone Oil / Exertion Sheen', min: 0, max: 0.55, step: 0.02, val: 0.16, fmt: (v) => `${Math.round(v * 100)}%` },
    ];
    this._mountSliders('skin-sliders', skinSliderSpecs, (key, val) => {
      this.skinControl?.updateSkinParams({ [key]: Number(val) });
    });

    // 9. Direct Joint Inspector
    const jointSliderSpecs = [
      { key: 'headYaw', label: 'Neck / Head Turn (Yaw)', min: -45, max: 45, step: 1, val: 0, fmt: (v) => `${v}°` },
      { key: 'headPitch', label: 'Head Tilt (Pitch)', min: -30, max: 30, step: 1, val: 0, fmt: (v) => `${v}°` },
      { key: 'spineFlex', label: 'Spine Flex / Arch', min: -25, max: 35, step: 1, val: 0, fmt: (v) => `${v}°` },
      { key: 'armRaise', label: 'Shoulder / Arm Elevation', min: -15, max: 95, step: 1, val: 0, fmt: (v) => `${v}°` },
      { key: 'kneeBend', label: 'Knee Flexion Offset', min: 0, max: 90, step: 1, val: 0, fmt: (v) => `${v}°` },
      { key: 'fingerCurl', label: 'All-30 Finger Curl', min: 0, max: 1, step: 0.02, val: 0.14, fmt: (v) => `${Math.round(v * 100)}%` },
    ];
    this._mountSliders('joint-sliders', jointSliderSpecs, (key, val) => {
      if (this.rig) this.rig.manualJointOffsets[key] = Number(val);
    });

    // 10. Physics Controls
    const physSliderSpecs = [
      { key: 'jiggleGain', label: 'Soft-Body Gravity & Jiggle Scale', min: 0, max: 2.0, step: 0.05, val: 1.0, fmt: (v) => `${v.toFixed(2)}x` },
    ];
    this._mountSliders('physics-sliders', physSliderSpecs, (key, val) => {
      if (this.morphs) this.morphs[key] = Number(val);
    });

    document.getElementById('toggle-colliders').addEventListener('change', (e) => {
      if (this.rapier?.debugGroup) this.rapier.debugGroup.visible = e.target.checked;
    });

    document.getElementById('toggle-strain-map').addEventListener('change', (e) => {
      this.wardrobe?.setStrainHeatmap(e.target.checked);
    });

    document.getElementById('toggle-autonomous').addEventListener('change', (e) => {
      if (this.morphs) this.morphs.autonomousEnabled = e.target.checked;
    });

    document.getElementById('btn-reset-cloth').addEventListener('click', () => {
      this.wardrobe?.resetAllCloth();
    });
  }

  _bindRangeSlider(id, outId, fmt, onChange) {
    const el = document.getElementById(id);
    const out = document.getElementById(outId);
    if (!el) return;
    const sync = () => {
      const min = parseFloat(el.min || 0);
      const max = parseFloat(el.max || 100);
      const val = parseFloat(el.value);
      const pct = ((val - min) / (max - min)) * 100;
      el.style.setProperty('--slider-progress', `${pct}%`);
      if (out) out.textContent = fmt(val);
      onChange(val);
    };
    sync();
    el.addEventListener('input', sync);
  }

  _mountSliders(containerId, specs, onChange) {
    const container = document.getElementById(containerId);
    if (!container) return;
    for (const s of specs) {
      const field = document.createElement('div');
      field.className = 'slider-field';

      const row = document.createElement('div');
      row.className = 'slider-label-row';

      const label = document.createElement('label');
      label.setAttribute('for', `slider-${s.key}`);
      label.textContent = s.label;

      const output = document.createElement('output');
      output.id = `out-${s.key}`;
      output.setAttribute('for', `slider-${s.key}`);
      output.textContent = s.fmt(s.val);

      row.append(label, output);

      const input = document.createElement('input');
      input.type = 'range';
      input.id = `slider-${s.key}`;
      input.min = s.min;
      input.max = s.max;
      input.step = s.step;
      input.value = s.val;

      const sync = () => {
        const val = parseFloat(input.value);
        const pct = ((val - s.min) / (s.max - s.min)) * 100;
        input.style.setProperty('--slider-progress', `${pct}%`);
        output.textContent = s.fmt(val);
        onChange(s.key, val);
      };
      sync();
      input.addEventListener('input', sync);

      field.append(row, input);
      container.appendChild(field);
    }
  }

  _renderGarmentCatalog() {
    if (!this.wardrobe) return;
    const containers = {
      undergarments: document.getElementById('catalog-undergarments'),
      bottoms: document.getElementById('catalog-bottoms'),
      tops: document.getElementById('catalog-tops'),
      outerwear: document.getElementById('catalog-outerwear'),
    };
    Object.values(containers).forEach((c) => {
      if (c) c.innerHTML = '';
    });

    for (const item of GARMENT_ITEMS) {
      const target = containers[item.category];
      if (!target) continue;
      const entry = this.wardrobe.garments.get(item.id);
      const isOn = this.wardrobe.equippedIds.has(item.id);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'garment-item' + (isOn ? ' is-equipped' : '');
      btn.setAttribute('aria-pressed', String(isOn));

      const dot = document.createElement('span');
      dot.className = 'garment-swatch-dot';
      dot.style.backgroundColor = entry ? entry.color : item.defaultColor;

      const meta = document.createElement('span');
      meta.className = 'garment-meta';
      const title = document.createElement('strong');
      title.textContent = item.name;
      const sub = document.createElement('span');
      sub.textContent = item.subtitle;
      meta.append(title, sub);

      const badge = document.createElement('span');
      badge.className = 'garment-state';
      badge.textContent = isOn ? 'Wearing' : 'Try On';

      btn.append(dot, meta, badge);
      btn.addEventListener('click', () => {
        this.wardrobe.toggleGarment(item.id);
        document.getElementById('active-fabric-name').textContent = item.name;
        this._renderGarmentCatalog();
        this._refreshMetricsUI();
      });
      target.appendChild(btn);
    }

    const activeEntry = this.wardrobe.garments.get(this.wardrobe.activeGarmentId);
    if (activeEntry) {
      document.getElementById('active-fabric-name').textContent = activeEntry.item.name;
    }
  }

  _refreshMetricsUI() {
    if (!this.morphs || !this.wardrobe) return;
    const m = this.morphs.computeMeasurements();
    document.getElementById('m-height').textContent = `${m.heightCm} cm`;
    document.getElementById('m-bust').textContent = `${m.bustCm} cm`;
    document.getElementById('m-waist').textContent = `${m.waistCm} cm`;
    document.getElementById('m-hips').textContent = `${m.hipsCm} cm`;
    document.getElementById('m-thigh').textContent = `${m.thighCm} cm`;
    document.getElementById('whr-value').textContent = `${m.whr}`;

    const mom = this.wardrobe.computeMomentScale(this.activePose);
    document.getElementById('moment-scale-label').textContent = `${mom.grade} · ${mom.pct}%`;
    document.getElementById('moment-fill').style.width = `${mom.pct}%`;
    document.getElementById('m-fit').textContent = `${mom.grade}`;

    const gp = this.morphs.garmentPhysics;
    document.getElementById('phys-chest-note').textContent =
      gp.sportsBraLift > 0.4
        ? 'High-support lift & compression active (86% bounce damping)'
        : gp.normalBraDrop > 0.3
          ? 'Unpadded natural teardrop gravity & full motion bounce'
          : 'Natural anatomical contour';

    document.getElementById('phys-glute-note').textContent =
      gp.leggingsLift > 0.4
        ? 'Compression leggings glute lift & streamlined thigh sweep'
        : gp.shortsFold > 0.4
          ? 'Shorts hem compression & visible under-glute fold + jiggle'
          : 'Uncompressed glute-to-thigh curve';

    document.getElementById('phys-waist-note').textContent =
      gp.waistbandIndent > 0.55
        ? 'Active elastic skin indentation around waist ring'
        : 'Light contour contact';
  }

  _onResize() {
    const w = this.stageEl.clientWidth || window.innerWidth;
    const h = this.stageEl.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  _animate() {
    requestAnimationFrame(() => this._animate());

    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.poseClock += dt;

    if (this.rig && this.morphs && this.rapier && this.wardrobe) {
      this.rig.update(dt, this.activePose, this.poseClock);
      this.morphs.update(dt, this.poseClock, this.activePose);
      const hScale = this.morphs.bodyParams.heightCm / 164.3;
      this.rapier.update(this.rig, this.morphs.bodyParams, hScale);
      this.hair.update(dt, this.poseClock, this.wardrobe.windEnabled);
      this.wardrobe.update(dt, this.poseClock);

      this.uiTick += dt;
      if (this.uiTick > 0.25) {
        this.uiTick = 0;
        this._refreshMetricsUI();
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}

const app = new NilaAtelierApp();
if (typeof window !== 'undefined') {
  window.__nilaApp = app;
}
app.init().catch((err) => {
  console.error('Nila Atelier failed to initialize:', err);
  const sub = document.getElementById('loading-sub');
  if (sub) sub.textContent = `Initialization error: ${err.message}`;
});
