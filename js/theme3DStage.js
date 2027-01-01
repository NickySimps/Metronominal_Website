/**
 * theme3DStage.js
 * Full-Depth Interactive Multi-Track x Multi-Bar Three.js 3D Stage & 5-Tier UI Extrusion Engine:
 *  - Bottom-of-theme-drawer 3D Scene slider (0%–100%) + Off/Subtle/Studio/Full 3D presets + Tilt Lock.
 *  - Dedicated interactive Three.js 3D Stage Viewport (#theme-3d-stage-dock) that reflects EVERY track,
 *    EVERY bar, EVERY beat, rests, accents, slices (multi-blade 3D sub-pillars), mute/solo states,
 *    and live per-track 3D playhead laser scanners + expanding floor shockwaves!
 *  - Full 3D interaction: drag to orbit 360°, wheel/buttons to zoom, camera presets (Iso/Stage/Top/Orbit),
 *    Expand/Compact toggle, and click/tap ANY 3D beat block directly to edit or select it via Raycaster!
 *  - Bespoke theme-authentic 3D worlds, bump-mapped surface textures, shadow-casting lights, and
 *    theme-shaped 3D beat geometry across all 18 themes.
 *  - Unified dynamic light source (cursor / mobile gyroscope) drives both Three.js shadows and CSS
 *    5-tier preserve-3d extrusion, specular sweeps, and opposing cast shadows on every 2D control.
 *  - 0% idle GPU/CPU at Off (Three.js lazy-loaded only when depth > 0; zero fake audio motion when silent).
 */

import AppState from './appState.js';
import BarDisplayController from './barDisplayController.js';
import visualBus from './visualBus.js';
import { textureUrl, resolveTextureId, loadSurfacePref } from './surfaceController.js';
import { getVisualBeatSlots } from './beatTiming.js';

const STORAGE_KEY = 'metronominal3DDepth';
const LOCK_STORAGE_KEY = 'metronominal3DLockTilt';
const PRESETS = [
  { val: 0, label: 'Off' },
  { val: 35, label: 'Subtle' },
  { val: 70, label: 'Studio' },
  { val: 100, label: 'Full 3D' },
];

const CAMERA_PRESETS = {
  iso:   { yaw: 0.34, pitch: 0.56, zoom: 1.0, autoOrbit: false },
  stage: { yaw: 0.0,  pitch: 0.28, zoom: 0.88, autoOrbit: false },
  top:   { yaw: 0.0,  pitch: 1.18, zoom: 1.05, autoOrbit: false },
  orbit: { yaw: 0.34, pitch: 0.52, zoom: 1.02, autoOrbit: true },
};

let THREE = null;
let threePromise = null;
let depthPct = 0;
let tiltLocked = false;
let expandedStage = false;
let activeCamPreset = 'iso';
let activeTheme = 'default';

let dockEl = null;
let stageWrapEl = null;
let canvasEl = null;
let statusPillEl = null;
let camPresetBtns = [];
let expandBtnEl = null;

let renderer = null;
let scene = null;
let camera = null;
let raycaster = null;
let worldGroup = null;
let sequencerGroup = null;
let shockwaveGroup = null;
let keyLight = null;
let fillLight = null;
let rimLight = null;
let ambientLight = null;
let textureLoader = null;
const textureCache = new Map();

// Live indexed multi-track x multi-bar 3D beat registry
const beatLookup = new Map(); // key "t:b:beatIdx" -> { group, baseY, pulse, isRest, x, z, yBase, accentColor }
const trackScanners = new Map(); // trackIndex -> { mesh, barOffsets, active }
let beatHitMeshes = [];
let shockwaves = [];
let worldAnimatedNodes = [];
let waveMesh = null;
let waveBasePos = null;
let lastStructureSig = '';
let sceneSpan = { width: 10, depth: 4, height: 3, centerY: 0 };

// Interactive Orbit Camera state
let orbitYaw = CAMERA_PRESETS.iso.yaw;
let orbitPitch = CAMERA_PRESETS.iso.pitch;
let orbitZoom = CAMERA_PRESETS.iso.zoom;
let targetYaw = orbitYaw;
let targetPitch = orbitPitch;
let targetZoom = orbitZoom;
let autoOrbit = false;
let dragState = null;

// Unified Light & DOM 3D tilt state
let rafId = null;
let lastFrameMs = 0;
let phaseSec = 0;
let smoothNx = 0.5;
let smoothNy = 0.35;
let targetNx = 0.5;
let targetNy = 0.35;
let gyroActive = false;
let dirtyFrames = 0;
let webglFailed = false;
let listenersBound = false;
let controlsApi = null;
let syncQueued = false;

const reducedMotionMq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
const forcedColorsMq = typeof matchMedia === 'function' ? matchMedia('(forced-colors: active)') : null;

function isSuppressed() {
  if (reducedMotionMq?.matches || forcedColorsMq?.matches) return true;
  if (document.body?.dataset?.plate === '3dRoom' || activeTheme === '3dRoom') return true;
  return false;
}

export function load3DDepthPref() {
  try {
    const raw = Number(localStorage.getItem(STORAGE_KEY));
    if (Number.isFinite(raw)) return Math.max(0, Math.min(100, Math.round(raw)));
  } catch { /* ignore */ }
  return 0;
}

export function save3DDepthPref(val) {
  const clamped = Math.max(0, Math.min(100, Math.round(Number(val) || 0)));
  try { localStorage.setItem(STORAGE_KEY, String(clamped)); } catch { /* ignore */ }
  return clamped;
}

function loadTiltLockPref() {
  try { return localStorage.getItem(LOCK_STORAGE_KEY) === '1'; } catch { return false; }
}

function saveTiltLockPref(locked) {
  try { localStorage.setItem(LOCK_STORAGE_KEY, locked ? '1' : '0'); } catch { /* ignore */ }
}

function readThemePalette() {
  const cs = getComputedStyle(document.documentElement);
  const pick = (prop, fallback) => {
    const v = cs.getPropertyValue(prop).trim();
    return v && !v.includes('gradient') ? v : fallback;
  };
  return {
    bg: pick('--Background', '#181822'),
    main: pick('--Main', '#00b430'),
    accent: pick('--Accent', '#ff9800'),
    highlight: pick('--Highlight', '#80e0a0'),
    alt1: pick('--Alt1', '#4682b4'),
    alt2: pick('--Alt2', '#dc143c'),
    text: pick('--TextPrimary', '#ffffff'),
  };
}

function makeColor(cssStr, fallbackHex = 0x4488ff) {
  try {
    return new THREE.Color(cssStr);
  } catch {
    return new THREE.Color(fallbackHex);
  }
}

function loadThemeTexture(themeName, tier = '', repeat = 5) {
  if (!THREE || !textureLoader) return null;
  const resolved = resolveTextureId(loadSurfacePref().texture, themeName);
  if (!resolved || resolved === 'none') return null;
  const url = textureUrl(resolved, tier);
  if (!url) return null;
  const key = `${url}@${repeat}`;
  if (textureCache.has(key)) return textureCache.get(key);

  const tex = textureLoader.load(
    url,
    () => { wake(8); },
    undefined,
    () => { /* optional texture */ }
  );
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.colorSpace = THREE.SRGBColorSpace;
  textureCache.set(key, tex);
  return tex;
}

function disposeGroup(group) {
  if (!group) return;
  const children = [...group.children];
  for (const obj of children) {
    group.remove(obj);
    obj.traverse?.((node) => {
      if (node.geometry) node.geometry.dispose();
      if (node.material) {
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        for (const m of mats) m.dispose();
      }
    });
  }
}

async function ensureThree() {
  if (THREE) return THREE;
  if (!threePromise) {
    threePromise = import('three').then((mod) => {
      THREE = mod;
      return THREE;
    }).catch((err) => {
      console.warn('Theme3DStage: Three.js unavailable, using CSS 3D depth only.', err);
      webglFailed = true;
      threePromise = null;
      return null;
    });
  }
  return threePromise;
}

/** Build the dedicated interactive 3D Multi-Track x Multi-Bar Stage Viewport above the tracks */
function ensureStageDock() {
  if (dockEl?.isConnected) return dockEl;

  const anchor = document.querySelector('.bar-display')
    || document.getElementById('all-tracks-wrapper')
    || document.querySelector('.metronome-container');
  if (!anchor) return null;

  dockEl = document.createElement('section');
  dockEl.id = 'theme-3d-stage-dock';
  dockEl.className = 'theme-3d-stage-dock';
  dockEl.setAttribute('aria-label', 'Interactive 3D Multi-Track Sequencer Stage');
  dockEl.hidden = true;

  dockEl.innerHTML = `
    <div class="theme-3d-hud">
      <div class="theme-3d-hud-left">
        <span class="theme-3d-status-pill">3D Stage</span>
        <span class="theme-3d-hint">Drag to orbit · Click any 3D beat</span>
      </div>
      <div class="theme-3d-hud-actions" role="group" aria-label="3D camera controls">
        <button type="button" class="theme-3d-cam-btn" data-cam="iso" aria-pressed="true">Iso</button>
        <button type="button" class="theme-3d-cam-btn" data-cam="stage" aria-pressed="false">Stage</button>
        <button type="button" class="theme-3d-cam-btn" data-cam="top" aria-pressed="false">Top</button>
        <button type="button" class="theme-3d-cam-btn" data-cam="orbit" aria-pressed="false">Orbit</button>
        <button type="button" class="theme-3d-zoom-btn" data-zoom="in" aria-label="Zoom in 3D view" title="Zoom in">＋</button>
        <button type="button" class="theme-3d-zoom-btn" data-zoom="out" aria-label="Zoom out 3D view" title="Zoom out">－</button>
        <button type="button" class="theme-3d-expand-btn" aria-pressed="false" title="Expand or compact 3D stage">⛶</button>
      </div>
    </div>
    <div class="theme-3d-viewport-wrap">
      <canvas id="theme-3d-stage-canvas" aria-label="Interactive 3D tracks and bars scene"></canvas>
    </div>
  `;

  if (anchor.classList.contains('metronome-container')) {
    anchor.appendChild(dockEl);
  } else {
    anchor.before(dockEl);
  }

  stageWrapEl = dockEl.querySelector('.theme-3d-viewport-wrap');
  canvasEl = dockEl.querySelector('#theme-3d-stage-canvas');
  statusPillEl = dockEl.querySelector('.theme-3d-status-pill');
  camPresetBtns = [...dockEl.querySelectorAll('.theme-3d-cam-btn')];
  expandBtnEl = dockEl.querySelector('.theme-3d-expand-btn');

  camPresetBtns.forEach((btn) => {
    btn.addEventListener('click', () => applyCameraPreset(btn.dataset.cam));
  });

  dockEl.querySelectorAll('.theme-3d-zoom-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const factor = btn.dataset.zoom === 'in' ? 0.84 : 1.18;
      targetZoom = Math.max(0.45, Math.min(2.2, targetZoom * factor));
      wake(24);
    });
  });

  expandBtnEl.addEventListener('click', () => {
    expandedStage = !expandedStage;
    dockEl.classList.toggle('is-expanded', expandedStage);
    expandBtnEl.setAttribute('aria-pressed', String(expandedStage));
    expandBtnEl.textContent = expandedStage ? '🗗' : '⛶';
    requestAnimationFrame(() => resizeRenderer());
    wake(20);
  });

  bindCanvasInteractions();
  return dockEl;
}

function applyCameraPreset(presetName) {
  const spec = CAMERA_PRESETS[presetName];
  if (!spec) return;
  activeCamPreset = presetName;
  targetYaw = spec.yaw;
  targetPitch = spec.pitch;
  targetZoom = spec.zoom;
  autoOrbit = spec.autoOrbit;
  camPresetBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cam === presetName)));
  wake(36);
}

function bindCanvasInteractions() {
  if (!canvasEl || canvasEl.dataset.orbitBound === '1') return;
  canvasEl.dataset.orbitBound = '1';

  canvasEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    canvasEl.setPointerCapture?.(e.pointerId);
    dragState = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false,
    };
  });

  canvasEl.addEventListener('pointermove', (e) => {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const dx = e.clientX - dragState.lastX;
    const dy = e.clientY - dragState.lastY;
    const total = Math.hypot(e.clientX - dragState.startX, e.clientY - dragState.startY);
    if (total > 6) {
      dragState.moved = true;
      autoOrbit = false;
      camPresetBtns.forEach((b) => {
        if (b.dataset.cam === 'orbit') b.setAttribute('aria-pressed', 'false');
      });
    }
    if (dragState.moved) {
      targetYaw -= dx * 0.0085;
      targetPitch = Math.max(0.14, Math.min(1.42, targetPitch + dy * 0.007));
      wake(24);
    }
    dragState.lastX = e.clientX;
    dragState.lastY = e.clientY;
  });

  const endDrag = (e) => {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const wasTap = !dragState.moved;
    const tapX = e.clientX;
    const tapY = e.clientY;
    dragState = null;
    if (wasTap) handle3DBeatTap(tapX, tapY);
  };
  canvasEl.addEventListener('pointerup', endDrag);
  canvasEl.addEventListener('pointercancel', () => { dragState = null; });

  canvasEl.addEventListener('wheel', (e) => {
    // Only zoom with Ctrl/Meta+Wheel so normal vertical page scrolling never gets trapped!
    if (depthPct <= 0 || (!e.ctrlKey && !e.metaKey)) return;
    e.preventDefault();
    const factor = e.deltaY > 0 ? 1.09 : 0.92;
    targetZoom = Math.max(0.45, Math.min(2.2, targetZoom * factor));
    wake(20);
  }, { passive: false });
}

function handle3DBeatTap(clientX, clientY) {
  if (!THREE || !raycaster || !camera || !canvasEl || !beatHitMeshes.length) return;
  const r = canvasEl.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return;
  const ndc = new THREE.Vector2(
    ((clientX - r.left) / r.width) * 2 - 1,
    -((clientY - r.top) / r.height) * 2 + 1
  );
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(beatHitMeshes, false);
  const hitMeta = hits[0]?.object?.userData;
  if (!hitMeta || !Number.isInteger(hitMeta.trackIndex)) return;

  const { trackIndex, barIndex, beatIndex } = hitMeta;
  trigger3DBeatPulse(trackIndex, barIndex, beatIndex);

  const domBeat = document.querySelector(
    `.bar-visual[data-container-index="${trackIndex}"][data-bar-index="${barIndex}"] .beat-square[data-beat-index="${beatIndex}"]`
  );
  if (domBeat) {
    BarDisplayController.applyBeatAction?.(domBeat);
    schedule3DSequencerSync(true);
  }
}

function resizeRenderer() {
  if (!renderer || !camera || !stageWrapEl) return;
  const r = stageWrapEl.getBoundingClientRect();
  const w = Math.max(240, Math.round(r.width));
  const h = Math.max(120, Math.round(r.height));
  renderer.setPixelRatio(Math.min(1.75, Math.max(1, window.devicePixelRatio || 1)));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  wake(8);
}

function ensureRenderer() {
  if (renderer || webglFailed || !THREE) return Boolean(renderer);
  try {
    ensureStageDock();
    if (!canvasEl) return false;

    renderer = new THREE.WebGLRenderer({
      canvas: canvasEl,
      alpha: false,
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.14;

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(45, 2, 0.1, 260);
    raycaster = new THREE.Raycaster();

    ambientLight = new THREE.AmbientLight(0xffffff, 0.78);
    keyLight = new THREE.DirectionalLight(0xffffff, 1.65);
    keyLight.position.set(10, 18, 12);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 64;
    const d = 22;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0007;

    fillLight = new THREE.PointLight(0x66ccff, 1.6, 65);
    fillLight.position.set(-14, 7, 10);
    rimLight = new THREE.PointLight(0xff66cc, 1.6, 65);
    rimLight.position.set(14, 8, -12);
    scene.add(ambientLight, keyLight, fillLight, rimLight);

    worldGroup = new THREE.Group();
    sequencerGroup = new THREE.Group();
    shockwaveGroup = new THREE.Group();
    scene.add(worldGroup, sequencerGroup, shockwaveGroup);

    textureLoader = new THREE.TextureLoader();

    if (typeof ResizeObserver !== 'undefined' && stageWrapEl) {
      const ro = new ResizeObserver(() => resizeRenderer());
      ro.observe(stageWrapEl);
    }
    return true;
  } catch (err) {
    console.warn('Theme3DStage: WebGL renderer creation failed.', err);
    webglFailed = true;
    return false;
  }
}

/** Build rich theme-specific 3D environment wrapping the multi-track stage */
function buildThemeWorld(themeName) {
  if (!THREE || !worldGroup || !scene) return;
  disposeGroup(worldGroup);
  worldAnimatedNodes = [];
  waveMesh = null;
  waveBasePos = null;

  const p = readThemePalette();
  const cBg = makeColor(p.bg, 0x161622);
  const cMain = makeColor(p.main, 0x00b430);
  const cAccent = makeColor(p.accent, 0xff9800);
  const cHigh = makeColor(p.highlight, 0x90e0a0);
  const cAlt1 = makeColor(p.alt1, 0x4682b4);

  const skin = themeName === 'random'
    ? (document.body.dataset.randomFx || 'random')
    : (themeName || 'default');

  const isDarkTheme = ['dark', 'hiVis', 'synthwave', 'evangelion01', 'spiderMan'].includes(skin)
    || document.body.classList.contains('is-dark');

  const skyColor = skin === 'synthwave' ? new THREE.Color(0x0b0320)
    : skin === 'spiderMan' ? new THREE.Color(0x071530)
    : skin === 'evangelion01' ? new THREE.Color(0x130e22)
    : skin === 'dark' ? new THREE.Color(0x060b18)
    : skin === 'beach' ? new THREE.Color(0x9eddf5)
    : cBg.clone().lerp(isDarkTheme ? new THREE.Color(0x000000) : new THREE.Color(0xffffff), 0.14);

  scene.background = skyColor;
  scene.fog = new THREE.FogExp2(skyColor, isDarkTheme ? 0.015 : 0.011);

  ambientLight.color.copy(isDarkTheme ? skyColor.clone().lerp(new THREE.Color(0xffffff), 0.55) : new THREE.Color(0xffffff));
  ambientLight.intensity = isDarkTheme ? 0.78 : 0.96;
  keyLight.color.copy(skin === 'synthwave' ? new THREE.Color(0xff99ee) : skin === 'evangelion01' ? new THREE.Color(0xffaa44) : new THREE.Color(0xffffff));
  keyLight.intensity = isDarkTheme ? 1.75 : 1.35;
  fillLight.color.copy(cMain);
  fillLight.intensity = isDarkTheme ? 2.0 : 1.1;
  rimLight.color.copy(cAccent);
  rimLight.intensity = isDarkTheme ? 2.1 : 1.2;

  const floorTex = loadThemeTexture(themeName, '', 10);
  const cardTex = loadThemeTexture(themeName, 'card', 3);

  const addFloor = (color, roughness = 0.65, metalness = 0.2) => {
    const geo = new THREE.PlaneGeometry(140, 140, 1, 1);
    const mat = new THREE.MeshStandardMaterial({
      color,
      map: floorTex || null,
      bumpMap: floorTex || null,
      bumpScale: 0.16,
      roughness,
      metalness,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = -0.32;
    mesh.receiveShadow = true;
    worldGroup.add(mesh);
    return mesh;
  };

  // Floating ambient depth particles
  const pCount = skin === 'dark' ? 380 : 140;
  const pArr = new Float32Array(pCount * 3);
  for (let i = 0; i < pCount; i++) {
    pArr[i * 3] = (Math.random() - 0.5) * 60;
    pArr[i * 3 + 1] = 0.8 + Math.random() * 18;
    pArr[i * 3 + 2] = (Math.random() - 0.5) * 55;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pArr, 3));
  const pColor = skin === 'dark' ? 0xc2e6ff
    : skin === 'synthwave' ? 0x00f5ff
    : skin === 'evangelion01' ? 0xff8c1a
    : skin === 'spiderMan' ? 0xe6f3ff
    : skin === 'helloKitty' ? 0xff7eb3
    : cAccent;
  const stars = new THREE.Points(pGeo, new THREE.PointsMaterial({ color: pColor, size: 0.22, transparent: true, opacity: 0.78 }));
  worldGroup.add(stars);
  worldAnimatedNodes.push({ node: stars, type: 'spinY', speed: 0.025, audioGain: 0.08 });

  if (skin === 'synthwave') {
    addFloor(new THREE.Color(0x0f0428), 0.45, 0.48);
    const grid = new THREE.GridHelper(110, 55, 0x00f5ff, 0xff2ad4);
    grid.position.y = -0.29;
    worldGroup.add(grid);

    const sun = new THREE.Mesh(
      new THREE.CircleGeometry(9, 44),
      new THREE.MeshBasicMaterial({ color: 0xff3da6, transparent: true, opacity: 0.86 })
    );
    sun.position.set(0, 7.5, -34);
    worldGroup.add(sun);
    worldAnimatedNodes.push({ node: sun, type: 'pulseScale', baseScale: 1, audioGain: 0.16 });

    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const peak = new THREE.Mesh(
          new THREE.ConeGeometry(6.2, 10 + i * 1.6, 5),
          new THREE.MeshStandardMaterial({
            color: 0x1b0742,
            emissive: side < 0 ? 0x00d8ff : 0xff00d4,
            emissiveIntensity: 0.45,
            wireframe: true,
          })
        );
        peak.position.set(side * (14 + i * 4.5), 4.2, -10 - i * 8);
        peak.rotation.y = i * 0.6;
        worldGroup.add(peak);
        worldAnimatedNodes.push({ node: peak, type: 'audioLift', baseY: peak.position.y, audioGain: 0.9 });
      }
    }
  } else if (skin === 'spiderMan') {
    addFloor(new THREE.Color(0x091630), 0.25, 0.72);
    const towerMat = new THREE.MeshStandardMaterial({
      color: 0x143570,
      map: floorTex || null,
      bumpMap: floorTex || null,
      bumpScale: 0.18,
      roughness: 0.2,
      metalness: 0.78,
      emissive: 0x0b1c3e,
      emissiveIntensity: 0.4,
    });
    const litMat = new THREE.MeshBasicMaterial({ color: 0xffe099, transparent: true, opacity: 0.84 });
    const towers = [
      [-14, -8, 4.2, 22, 4.2], [14, -8, 4.2, 24, 4.2],
      [-19, -18, 5.2, 28, 5.2], [19, -18, 5.2, 26, 5.2],
      [-8, -26, 5.8, 32, 5.8], [8, -26, 5.8, 30, 5.8],
    ];
    for (const [x, z, w, h, d] of towers) {
      const bldg = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), towerMat);
      bldg.position.set(x, h / 2 - 0.4, z);
      bldg.castShadow = true;
      worldGroup.add(bldg);
      for (let wy = 0; wy < 6; wy++) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.34, d + 0.08), litMat);
        band.position.set(x, 1.5 + wy * 3.1, z);
        worldGroup.add(band);
      }
    }
    const webMat = new THREE.LineBasicMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0.62 });
    for (let i = 0; i < 6; i++) {
      const y = 3.2 + i * 1.4;
      const z = -6 - i * 3.5;
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(-14, y + 1.5, z),
        new THREE.Vector3(0, y - 0.9, z + 1.4),
        new THREE.Vector3(14, y + 1.2, z)
      );
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(22)), webMat);
      worldGroup.add(line);
    }
  } else if (skin === 'evangelion01') {
    addFloor(new THREE.Color(0x161224), 0.5, 0.58);
    const grid = new THREE.GridHelper(90, 45, 0xff8a1e, 0x3a2860);
    grid.position.y = -0.29;
    worldGroup.add(grid);
    const hexRingMat = new THREE.MeshStandardMaterial({
      color: 0xff8a1e,
      emissive: 0xff6a00,
      emissiveIntensity: 0.75,
      wireframe: true,
    });
    for (let i = 0; i < 4; i++) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(5.5 + i * 2.5, 5.9 + i * 2.5, 8), hexRingMat);
      ring.position.set(0, 5.2, -16 - i * 3.5);
      ring.rotation.z = (i * Math.PI) / 8;
      worldGroup.add(ring);
      worldAnimatedNodes.push({ node: ring, type: 'spinZ', speed: (i % 2 === 0 ? 1 : -1) * (0.14 + i * 0.04), audioGain: 0.4 });
    }
    const pylonMat = new THREE.MeshStandardMaterial({
      color: 0x2c3240,
      map: cardTex || floorTex || null,
      bumpMap: cardTex || floorTex || null,
      bumpScale: 0.16,
      roughness: 0.42,
      metalness: 0.76,
    });
    const neonGreen = new THREE.MeshBasicMaterial({ color: 0x8dff2a });
    const neonAmber = new THREE.MeshBasicMaterial({ color: 0xff8a1e });
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(1.8, 13, 2.0), pylonMat);
        pylon.position.set(side * (14 + i * 3.5), 6, -6 - i * 7);
        pylon.castShadow = true;
        worldGroup.add(pylon);
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 12.2, 2.06), i % 2 === 0 ? neonGreen : neonAmber);
        strip.position.set(pylon.position.x - side * 0.88, 6, pylon.position.z);
        worldGroup.add(strip);
      }
    }
  } else if (skin === 'beach') {
    const waveGeo = new THREE.PlaneGeometry(110, 90, 42, 32);
    waveGeo.rotateX(-Math.PI / 2);
    waveBasePos = new Float32Array(waveGeo.attributes.position.array);
    const waveMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0x0d98be),
      roughness: 0.18,
      metalness: 0.36,
      flatShading: true,
    });
    waveMesh = new THREE.Mesh(waveGeo, waveMat);
    waveMesh.position.set(0, -0.45, -4);
    waveMesh.receiveShadow = true;
    worldGroup.add(waveMesh);

    const sun = new THREE.Mesh(
      new THREE.SphereGeometry(4.5, 24, 24),
      new THREE.MeshBasicMaterial({ color: 0xffcc6e })
    );
    sun.position.set(12, 11, -34);
    worldGroup.add(sun);
  } else if (skin === 'iceCream') {
    addFloor(new THREE.Color(0xe9c492), 0.86, 0.05);
    const grid = new THREE.GridHelper(96, 48, 0xb87b3e, 0xd49d60);
    grid.position.y = -0.29;
    worldGroup.add(grid);
    const scoopColors = [0xffa6c9, 0x9ef0d4, 0xfff0a8, 0xd7b3ff];
    for (let i = 0; i < 8; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const scoop = new THREE.Mesh(
        new THREE.SphereGeometry(1.8 + (i % 2) * 0.5, 20, 20),
        new THREE.MeshStandardMaterial({ color: scoopColors[i % scoopColors.length], roughness: 0.62 })
      );
      scoop.position.set(side * (12 + (i % 3) * 3.2), 1.8 + (i % 3) * 1.4, -6 - Math.floor(i / 2) * 6);
      scoop.castShadow = true;
      worldGroup.add(scoop);
      worldAnimatedNodes.push({ node: scoop, type: 'audioLift', baseY: scoop.position.y, audioGain: 0.5 });
    }
  } else if (skin === 'helloKitty') {
    addFloor(new THREE.Color(0xffd7e6), 0.85, 0.05);
    const knotMat = new THREE.MeshStandardMaterial({ color: 0xff4d88, roughness: 0.28, metalness: 0.12 });
    const pearlMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.16, metalness: 0.28 });
    for (const side of [-1, 1]) {
      const bow = new THREE.Mesh(new THREE.TorusKnotGeometry(2.2, 0.48, 48, 10, 2, 3), knotMat);
      bow.position.set(side * 12, 4.5, -10);
      bow.castShadow = true;
      worldGroup.add(bow);
      worldAnimatedNodes.push({ node: bow, type: 'spinY', speed: side * 0.22, audioGain: 0.26 });
    }
    for (let i = 0; i < 10; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 16), pearlMat);
      pearl.position.set(side * (10 + (i % 3) * 2.8), 1.2 + (i % 3) * 1.5, -4 - i * 2.2);
      worldGroup.add(pearl);
      worldAnimatedNodes.push({ node: pearl, type: 'audioLift', baseY: pearl.position.y, audioGain: 0.5 });
    }
  } else {
    addFloor(cBg.clone().lerp(cHigh, isDarkTheme ? 0.12 : 0.2), 0.68, isDarkTheme ? 0.45 : 0.16);
    const grid = new THREE.GridHelper(96, 48, cMain, cAlt1);
    grid.position.y = -0.29;
    grid.material.transparent = true;
    grid.material.opacity = isDarkTheme ? 0.4 : 0.22;
    worldGroup.add(grid);

    if (skin === 'dark') {
      for (let i = 0; i < 3; i++) {
        const arm = new THREE.Mesh(
          new THREE.TorusGeometry(8 + i * 2.6, 0.08, 10, 64),
          new THREE.MeshStandardMaterial({ color: i === 1 ? 0xfde047 : 0x88cfff, emissive: 0x3b82f6, emissiveIntensity: 0.45 })
        );
        arm.position.set(0, 5.5, -16);
        arm.rotation.set(0.4 + i * 0.5, i * 0.7, 0);
        worldGroup.add(arm);
        worldAnimatedNodes.push({ node: arm, type: 'spinY', speed: (i % 2 ? -1 : 1) * 0.11, audioGain: 0.22 });
      }
    } else {
      const matA = new THREE.MeshStandardMaterial({ color: cMain, map: cardTex || null, bumpMap: cardTex || null, bumpScale: 0.14, roughness: 0.5, metalness: 0.24 });
      const matB = new THREE.MeshStandardMaterial({ color: cAccent, roughness: 0.4, metalness: 0.22 });
      for (let i = 0; i < 6; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const rank = Math.floor(i / 2);
        const geo = skin === 'comicBook' || skin === 'manga'
          ? new THREE.BoxGeometry(2.4, 7.5, 2.4)
          : new THREE.OctahedronGeometry(1.8);
        const mesh = new THREE.Mesh(geo, i % 2 === 0 ? matA : matB);
        mesh.position.set(side * (13 + rank * 3.5), 3.4 + (rank % 2) * 1.4, -7 - rank * 6.5);
        mesh.castShadow = true;
        worldGroup.add(mesh);
        if (skin === 'comicBook' || skin === 'manga') {
          mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0x111115 })));
        }
        worldAnimatedNodes.push({ node: mesh, type: i % 2 === 0 ? 'spinY' : 'audioLift', baseY: mesh.position.y, speed: side * 0.16, audioGain: 0.55 });
      }
    }
  }
}

/** Build a structural fingerprint so we rebuild 3D tracks/bars ONLY when musical structure changes */
function computeStructureSignature(tracks, selTrack, selBar) {
  return `${activeTheme}|${selTrack}:${selBar}|` + tracks.map((t) => (
    `${t.muted ? 1 : 0}${t.solo ? 1 : 0}:` + (t.barSettings || []).map((b) => (
      `${b.beats}x${b.subdivision}|r${(b.rests || []).join(',')}|v${JSON.stringify(b.velocities || {})}|s${JSON.stringify(b.beatSlices || {})}`
    )).join(';')
  )).join('||');
}

/** Build theme-styled 3D beat geometry (including sliced sub-pillars & ice-cream sandwich layers!) */
function createBeatSculpture(skin, w, h, d, baseColor, accentColor, isRest, isAccent, sliceCount, btnTex, trackIndex, barIndex, beatIndex) {
  const group = new THREE.Group();

  const makeHitBox = (mesh) => {
    mesh.userData = { trackIndex, barIndex, beatIndex };
    beatHitMeshes.push(mesh);
    return mesh;
  };

  if (sliceCount > 1 && !isRest) {
    // Sliced beat -> split into distinct physical 3D sub-pillars!
    const blades = Math.min(6, sliceCount);
    const gap = Math.min(0.06, w * 0.08);
    const bladeW = Math.max(0.06, (w - gap * (blades - 1)) / blades);
    const mat = new THREE.MeshStandardMaterial({
      color: accentColor,
      map: btnTex || null,
      emissive: accentColor,
      emissiveIntensity: 0.34,
      roughness: 0.28,
      metalness: 0.3,
    });
    for (let s = 0; s < blades; s++) {
      const bx = -w / 2 + bladeW / 2 + s * (bladeW + gap);
      const bladeH = h * (0.88 + (s % 2) * 0.18);
      const m = new THREE.Mesh(new THREE.BoxGeometry(bladeW, bladeH, d * 0.92), mat.clone());
      m.position.set(bx, bladeH / 2, 0);
      m.castShadow = true;
      m.receiveShadow = true;
      makeHitBox(m);
      group.add(m);
    }
    return group;
  }

  if (skin === 'iceCream' && !isRest) {
    // Real 3-layer 3D Ice Cream Sandwich beat block!
    const waferH = h * 0.26;
    const creamH = h * 0.48;
    const waferMat = new THREE.MeshStandardMaterial({ color: 0x4a2716, map: btnTex || null, roughness: 0.8 });
    const creamMat = new THREE.MeshStandardMaterial({ color: baseColor, emissive: baseColor, emissiveIntensity: 0.14, roughness: 0.52 });
    const bot = new THREE.Mesh(new THREE.BoxGeometry(w, waferH, d), waferMat);
    bot.position.y = waferH / 2;
    const mid = new THREE.Mesh(new THREE.BoxGeometry(w * 0.95, creamH, d * 0.95), creamMat);
    mid.position.y = waferH + creamH / 2;
    const top = new THREE.Mesh(new THREE.BoxGeometry(w, waferH, d), waferMat.clone());
    top.position.y = waferH + creamH + waferH / 2;
    [bot, mid, top].forEach((m) => { m.castShadow = true; m.receiveShadow = true; makeHitBox(m); group.add(m); });
    return group;
  }

  let geo;
  if (skin === 'helloKitty') {
    geo = new THREE.CylinderGeometry(Math.min(w, d) * 0.46, Math.min(w, d) * 0.48, h, 20);
  } else if (skin === 'evangelion01') {
    geo = new THREE.CylinderGeometry(Math.min(w, d) * 0.48, Math.min(w, d) * 0.52, h, 6);
  } else {
    geo = new THREE.BoxGeometry(w, h, d);
  }

  const mat = new THREE.MeshStandardMaterial({
    color: baseColor,
    map: btnTex || null,
    bumpMap: btnTex || null,
    bumpScale: 0.08,
    emissive: isRest ? new THREE.Color(0x000000) : baseColor,
    emissiveIntensity: isRest ? 0.02 : isAccent ? 0.36 : 0.16,
    roughness: skin === 'spiderMan' ? 0.16 : skin === 'tuxedo' ? 0.22 : 0.42,
    metalness: skin === 'spiderMan' || skin === 'gundam' || skin === 'evangelion01' ? 0.58 : 0.2,
    transparent: isRest,
    opacity: isRest ? 0.45 : 1,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = h / 2;
  mesh.castShadow = !isRest;
  mesh.receiveShadow = true;
  makeHitBox(mesh);
  group.add(mesh);

  if (skin === 'comicBook' || skin === 'manga' || skin === 'synthwave' || isAccent) {
    const edgeColor = (skin === 'comicBook' || skin === 'manga') ? 0x111115 : accentColor;
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo),
      new THREE.LineBasicMaterial({ color: edgeColor, transparent: true, opacity: isRest ? 0.35 : 0.85 })
    );
    mesh.add(edges);
  }

  return group;
}

/** Rebuild the ENTIRE multi-track x multi-bar 3D sequencer architecture */
export function sync3DBeatBlocks(force = false) {
  if (!THREE || !sequencerGroup) return;

  const tracks = AppState.getTracks?.() || [];
  const selTrack = AppState.getSelectedTrackIndex?.() ?? 0;
  const selBar = AppState.getSelectedBarIndexInContainer?.() ?? 0;
  const sig = computeStructureSignature(tracks, selTrack, selBar);
  if (!force && sig === lastStructureSig) return;
  lastStructureSig = sig;

  disposeGroup(sequencerGroup);
  beatLookup.clear();
  trackScanners.clear();
  beatHitMeshes = [];

  if (!tracks.length) return;

  const totalBars = tracks.reduce((sum, t) => sum + (t.barSettings?.length || 0), 0);
  if (statusPillEl) {
    statusPillEl.textContent = `3D Stage · ${tracks.length} ${tracks.length === 1 ? 'Track' : 'Tracks'} · ${totalBars} ${totalBars === 1 ? 'Bar' : 'Bars'}`;
  }

  const p = readThemePalette();
  const paletteCycle = [
    makeColor(p.main, 0x00b430),
    makeColor(p.accent, 0xff9800),
    makeColor(p.alt1, 0x4682b4),
    makeColor(p.alt2, 0xdc143c),
    makeColor(p.highlight, 0x90e0a0),
  ];
  const cAccent = makeColor(p.accent, 0xff9800);
  const cHigh = makeColor(p.highlight, 0x90e0a0);
  const cBg = makeColor(p.bg, 0x181822);
  const cardTex = loadThemeTexture(activeTheme, 'card', 2);
  const btnTex = loadThemeTexture(activeTheme, 'btn', 1);
  const skin = activeTheme === 'random' ? (document.body.dataset.randomFx || 'random') : (activeTheme || 'default');
  const anySolo = tracks.some((t) => t.solo);

  // Dimensions for multi-bar & multi-track layout
  const BAR_WIDTH = 4.6;
  const BAR_GAP = 0.55;
  const TRACK_DEPTH = 2.05;
  const TRACK_GAP = 0.95;
  const TRACK_STEP_Y = 0.58; // Stadium-riser elevation per track so back tracks are always visible!

  const maxBars = Math.max(1, ...tracks.map((t) => t.barSettings?.length || 1));
  const maxWidth = maxBars * BAR_WIDTH + (maxBars - 1) * BAR_GAP;
  const totalZ = tracks.length * TRACK_DEPTH + (tracks.length - 1) * TRACK_GAP;

  sceneSpan = {
    width: Math.max(6, maxWidth),
    depth: Math.max(3, totalZ),
    height: Math.max(2.5, (tracks.length - 1) * TRACK_STEP_Y + 2.4),
    centerY: ((tracks.length - 1) * TRACK_STEP_Y) * 0.45 + 0.5,
  };

  for (let tIdx = 0; tIdx < tracks.length; tIdx++) {
    const track = tracks[tIdx];
    const bars = track.barSettings || [];
    const effMuted = Boolean(track.muted) || (anySolo && !track.solo);
    const trackColor = paletteCycle[tIdx % paletteCycle.length];
    const trackZ = totalZ / 2 - TRACK_DEPTH / 2 - tIdx * (TRACK_DEPTH + TRACK_GAP);
    const trackBaseY = tIdx * TRACK_STEP_Y + (effMuted ? -0.18 : track.solo ? 0.22 : 0);

    const laneWidth = bars.length * BAR_WIDTH + Math.max(0, bars.length - 1) * BAR_GAP;
    const laneStartX = -laneWidth / 2;

    // Continuous 3D track bridge spine connecting all bars of this track
    const spineGeo = new THREE.BoxGeometry(laneWidth + 0.7, 0.24, TRACK_DEPTH + 0.35);
    const spineMat = new THREE.MeshStandardMaterial({
      color: effMuted ? cBg.clone().multiplyScalar(0.5) : trackColor.clone().lerp(cBg, 0.55),
      map: cardTex || null,
      bumpMap: cardTex || null,
      bumpScale: 0.12,
      emissive: track.solo ? cAccent : trackColor,
      emissiveIntensity: effMuted ? 0.02 : track.solo ? 0.35 : (tIdx === selTrack ? 0.16 : 0.06),
      roughness: 0.46,
      metalness: 0.35,
    });
    const spine = new THREE.Mesh(spineGeo, spineMat);
    spine.position.set(0, trackBaseY, trackZ);
    spine.castShadow = true;
    spine.receiveShadow = true;
    sequencerGroup.add(spine);

    // Front color-coded track strip trim
    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(laneWidth + 0.74, 0.09, 0.08),
      new THREE.MeshBasicMaterial({ color: effMuted ? 0x555566 : trackColor })
    );
    trim.position.set(0, trackBaseY + 0.1, trackZ + (TRACK_DEPTH + 0.35) / 2);
    sequencerGroup.add(trim);

    // Per-track 3D playhead laser scanner bar (hidden until playback hits this track!)
    const scannerGeo = new THREE.BoxGeometry(0.12, 1.85, TRACK_DEPTH + 0.5);
    const scannerMat = new THREE.MeshBasicMaterial({
      color: cAccent,
      transparent: true,
      opacity: 0.72,
    });
    const scannerMesh = new THREE.Mesh(scannerGeo, scannerMat);
    scannerMesh.position.set(laneStartX, trackBaseY + 0.95, trackZ);
    scannerMesh.visible = false;
    sequencerGroup.add(scannerMesh);
    trackScanners.set(tIdx, { mesh: scannerMesh, trackBaseY, trackZ });

    for (let bIdx = 0; bIdx < bars.length; bIdx++) {
      const bar = bars[bIdx];
      const barCenterX = laneStartX + bIdx * (BAR_WIDTH + BAR_GAP) + BAR_WIDTH / 2;
      const isSelectedBar = tIdx === selTrack && bIdx === selBar;

      // Distinct beveled 3D Measure Platform for EACH bar
      const trayGeo = new THREE.BoxGeometry(BAR_WIDTH, 0.22, TRACK_DEPTH - 0.15);
      const trayMat = new THREE.MeshStandardMaterial({
        color: isSelectedBar ? trackColor.clone().lerp(cHigh, 0.32) : cBg.clone().lerp(trackColor, 0.28),
        map: cardTex || null,
        roughness: 0.5,
        metalness: 0.24,
        emissive: isSelectedBar ? cAccent : trackColor,
        emissiveIntensity: effMuted ? 0.01 : isSelectedBar ? 0.22 : 0.05,
      });
      const tray = new THREE.Mesh(trayGeo, trayMat);
      tray.position.set(barCenterX, trackBaseY + 0.22, trackZ);
      tray.castShadow = true;
      tray.receiveShadow = true;
      sequencerGroup.add(tray);

      if (isSelectedBar) {
        tray.add(new THREE.LineSegments(
          new THREE.EdgesGeometry(trayGeo),
          new THREE.LineBasicMaterial({ color: cAccent })
        ));
      }

      // Glowing 3D Bar-Divider Gate between consecutive bars!
      if (bIdx > 0) {
        const divX = barCenterX - BAR_WIDTH / 2 - BAR_GAP / 2;
        const gate = new THREE.Mesh(
          new THREE.BoxGeometry(0.1, 0.85, TRACK_DEPTH + 0.1),
          new THREE.MeshStandardMaterial({
            color: cAccent,
            emissive: cAccent,
            emissiveIntensity: effMuted ? 0.05 : 0.45,
            roughness: 0.3,
            metalness: 0.5,
          })
        );
        gate.position.set(divX, trackBaseY + 0.42, trackZ);
        gate.castShadow = true;
        sequencerGroup.add(gate);
      }

      // Individual 3D Beats inside this bar
      const slots = getVisualBeatSlots(bar);
      const count = Math.max(1, Math.min(32, slots.length));
      const padMargin = 0.22;
      const innerW = BAR_WIDTH - padMargin * 2;
      const stepX = innerW / count;
      const beatW = Math.max(0.1, stepX * 0.78);
      const beatD = Math.min(1.18, TRACK_DEPTH - 0.55);
      const rests = new Set(bar.rests || []);
      const velocities = bar.velocities || {};
      const slices = bar.beatSlices || {};

      for (let i = 0; i < count; i++) {
        const slot = slots[i];
        const beatIdx = slot.index;
        const isRest = rests.has(beatIdx);
        const vel = velocities[beatIdx] ?? (slot.mainBeat ? 0.9 : 0.65);
        const isAccent = !isRest && vel >= 0.95;
        const sliceCount = Number(slices[beatIdx]) || 1;

        const baseH = isRest ? 0.12 : isAccent ? 1.15 : slot.mainBeat ? 0.78 : 0.5;
        const bColor = effMuted
          ? new THREE.Color(0x505568)
          : isRest
            ? cBg.clone().lerp(new THREE.Color(0x555566), 0.5)
            : isAccent
              ? cAccent
              : slot.mainBeat
                ? trackColor
                : trackColor.clone().lerp(cHigh, 0.45);

        const sculpture = createBeatSculpture(
          skin, beatW, baseH, beatD, bColor, cAccent, isRest, isAccent, sliceCount, btnTex,
          tIdx, bIdx, beatIdx
        );
        const bx = barCenterX - innerW / 2 + stepX * (i + 0.5);
        const baseY = trackBaseY + 0.34;
        sculpture.position.set(bx, baseY, trackZ);
        sequencerGroup.add(sculpture);

        beatLookup.set(`${tIdx}:${bIdx}:${beatIdx}`, {
          group: sculpture,
          baseY,
          x: bx,
          z: trackZ,
          pulse: 0,
          isRest,
          accentColor: isAccent ? cAccent : trackColor,
        });
      }
    }
  }

  wake(24);
}

function schedule3DSequencerSync(force = false) {
  if (depthPct <= 0 || !renderer) return;
  if (force) lastStructureSig = '';
  if (syncQueued) return;
  syncQueued = true;
  requestAnimationFrame(() => {
    syncQueued = false;
    sync3DBeatBlocks(force);
  });
}

function spawnBeatShockwave(x, y, z, color) {
  if (!THREE || !shockwaveGroup) return;
  if (shockwaves.length >= 10) {
    const oldest = shockwaves.shift();
    shockwaveGroup.remove(oldest.mesh);
    oldest.mesh.geometry.dispose();
    oldest.mesh.material.dispose();
  }
  const geo = new THREE.RingGeometry(0.28, 0.46, 24);
  const mat = new THREE.MeshBasicMaterial({
    color,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y + 0.04, z);
  shockwaveGroup.add(mesh);
  shockwaves.push({ mesh, life: 1 });
}

function trigger3DBeatPulse(trackIndex, barIndex, beatIndex) {
  if (depthPct <= 0 || isSuppressed()) return;
  const entry = beatLookup.get(`${trackIndex}:${barIndex}:${beatIndex}`);
  const scanner = trackScanners.get(trackIndex);
  if (entry) {
    if (scanner) {
      scanner.mesh.visible = true;
      scanner.mesh.position.set(entry.x, scanner.trackBaseY + 0.95, scanner.trackZ);
    }
    if (!entry.isRest) {
      entry.pulse = 1;
      spawnBeatShockwave(entry.x, entry.baseY, entry.z, entry.accentColor);
    }
    wake(40);
  }
}

function clear3DPlayheads() {
  for (const sc of trackScanners.values()) sc.mesh.visible = false;
  wake(12);
}

function applyDepthCSS() {
  const norm = isSuppressed() ? 0 : depthPct / 100;
  const root = document.documentElement;
  root.style.setProperty('--theme-3d-depth', norm.toFixed(3));
  root.style.setProperty('--theme-3d-tilt-lock', tiltLocked ? '0' : '1');
  document.body?.classList.toggle('theme-3d-active', norm > 0);
  document.body?.classList.toggle('theme-3d-tilt-locked', tiltLocked);
  document.body.dataset.theme3dDepth = String(Math.round(norm * 100));

  if (norm <= 0) {
    root.style.setProperty('--d3-card-rx', '0deg');
    root.style.setProperty('--d3-card-ry', '0deg');
    root.style.setProperty('--d3-sx', '0');
    root.style.setProperty('--d3-sy', '1');
    root.style.setProperty('--d3-lx', '50%');
    root.style.setProperty('--d3-ly', '18%');
  }

  if (dockEl) {
    const show = norm > 0 && !webglFailed;
    dockEl.hidden = !show;
    if (show && !expandedStage) {
      // Smoothly scale stage height from 165px (1%) -> 340px (100%)
      const h = Math.round(165 + norm * 175);
      dockEl.style.setProperty('--stage-3d-h', `${h}px`);
    }
  }
}

function updateUnifiedLightCSS(norm) {
  const root = document.documentElement;
  const tiltMul = tiltLocked ? 0 : 1;
  const cardRx = ((4.0 * norm) + (0.5 - smoothNy) * 10 * norm) * tiltMul;
  const cardRy = ((smoothNx - 0.5) * 12 * norm) * tiltMul;
  const sx = (0.5 - smoothNx) * 1.8;
  const sy = 0.85 + (0.5 - smoothNy) * 0.9;
  const lx = Math.round(Math.max(5, Math.min(95, smoothNx * 100)));
  const ly = Math.round(Math.max(5, Math.min(95, smoothNy * 100)));

  root.style.setProperty('--d3-card-rx', `${cardRx.toFixed(2)}deg`);
  root.style.setProperty('--d3-card-ry', `${cardRy.toFixed(2)}deg`);
  root.style.setProperty('--d3-sx', sx.toFixed(3));
  root.style.setProperty('--d3-sy', sy.toFixed(3));
  root.style.setProperty('--d3-lx', `${lx}%`);
  root.style.setProperty('--d3-ly', `${ly}%`);
}

function wake(frames = 28) {
  dirtyFrames = Math.max(dirtyFrames, frames);
  if (rafId === null && depthPct > 0 && !isSuppressed() && !document.hidden) {
    lastFrameMs = performance.now();
    rafId = requestAnimationFrame(renderLoop);
  }
}

function stopLoop() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}

function renderLoop(now) {
  rafId = null;
  if (depthPct <= 0 || isSuppressed() || document.hidden) return;

  const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameMs) / 1000));
  lastFrameMs = now;
  const norm = depthPct / 100;

  // Strictly real audio energy (0 when silent — zero fake equalizer bounce!)
  const audio = visualBus.audio;
  const realEnergy = audio.isPlaying ? Math.min(1, audio.energy * 1.55 + audio.beatPulse * 0.45) : 0;
  const realLow = audio.isPlaying ? Math.min(1, audio.low * 1.7) : 0;

  const p = visualBus.pointer;
  if (!gyroActive) {
    if (p.inside && p.active > 0.02) {
      targetNx = p.nx;
      targetNy = p.ny;
    } else {
      targetNx = 0.5;
      targetNy = 0.34;
    }
  }
  smoothNx += (targetNx - smoothNx) * Math.min(1, dt * 7);
  smoothNy += (targetNy - smoothNy) * Math.min(1, dt * 7);
  updateUnifiedLightCSS(norm);

  let anyBeatMoving = false;
  let anyShockwave = false;

  if (renderer && scene && camera) {
    if (autoOrbit) targetYaw += dt * 0.32;
    orbitYaw += (targetYaw - orbitYaw) * Math.min(1, dt * 8);
    orbitPitch += (targetPitch - orbitPitch) * Math.min(1, dt * 8);
    orbitZoom += (targetZoom - orbitZoom) * Math.min(1, dt * 8);

    // Auto-frame ALL tracks and ALL bars dynamically!
    const fovRad = (camera.fov * Math.PI) / 180;
    const fitSpan = Math.max(sceneSpan.width / Math.max(0.9, camera.aspect * 1.15), sceneSpan.depth * 1.45, 7.2);
    const radius = ((fitSpan * 0.62) / Math.tan(fovRad / 2) + 3.2) * orbitZoom;

    const parallaxYaw = (tiltLocked || dragState) ? 0 : (smoothNx - 0.5) * 0.22 * norm;
    const parallaxPitch = (tiltLocked || dragState) ? 0 : (0.5 - smoothNy) * 0.12 * norm;
    const yaw = orbitYaw + parallaxYaw;
    const pitch = Math.max(0.14, Math.min(1.44, orbitPitch + parallaxPitch));

    const cx = Math.sin(yaw) * Math.cos(pitch) * radius;
    const cy = sceneSpan.centerY + Math.sin(pitch) * radius;
    const cz = Math.cos(yaw) * Math.cos(pitch) * radius;
    camera.position.set(cx, cy, cz);
    camera.lookAt(0, sceneSpan.centerY, 0);

    if (keyLight) {
      keyLight.position.set((smoothNx - 0.5) * 24, 16 + (0.5 - smoothNy) * 6, 12);
    }

    const motionScale = audio.isPlaying ? (1 + realEnergy * 1.4) : 0.22;
    phaseSec += dt * motionScale;

    for (const item of worldAnimatedNodes) {
      if (item.type === 'spinZ') {
        item.node.rotation.z += dt * item.speed * (0.4 + realEnergy * item.audioGain * 4.2);
      } else if (item.type === 'spinY') {
        item.node.rotation.y += dt * item.speed * (0.4 + realEnergy * item.audioGain * 4.2);
      } else if (item.type === 'audioLift') {
        item.node.position.y = item.baseY + realLow * item.audioGain * norm * 2.0;
      } else if (item.type === 'pulseScale') {
        const s = item.baseScale + realLow * item.audioGain * norm;
        item.node.scale.set(s, s, 1);
      }
    }

    if (waveMesh && waveBasePos) {
      const pos = waveMesh.geometry.attributes.position;
      const amp = (0.24 + realLow * 1.0) * norm;
      for (let i = 0; i < pos.count; i++) {
        const bx = waveBasePos[i * 3];
        const bz = waveBasePos[i * 3 + 2];
        pos.setY(i, Math.sin(bx * 0.35 + phaseSec * 1.6) * Math.cos(bz * 0.3 + phaseSec * 1.1) * amp);
      }
      pos.needsUpdate = true;
      waveMesh.geometry.computeVertexNormals();
    }

    // Animate every launched 3D beat across all tracks & bars
    for (const st of beatLookup.values()) {
      if (st.pulse > 0.004) {
        st.pulse *= Math.pow(0.038, dt);
        anyBeatMoving = true;
      } else if (st.pulse !== 0) {
        st.pulse = 0;
      }
      const lift = st.pulse * (1.1 + norm * 0.9);
      const scaleY = 1 + st.pulse * (0.55 + norm * 0.55);
      st.group.position.y = st.baseY + lift;
      st.group.scale.set(1 + st.pulse * 0.14, scaleY, 1 + st.pulse * 0.14);
      st.group.traverse((child) => {
        if (child.isMesh && child.material && !st.isRest && child.material.emissiveIntensity !== undefined) {
          child.material.emissiveIntensity = 0.18 + st.pulse * 1.35 + realEnergy * 0.22;
        }
      });
    }

    // Animate expanding shockwave rings
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const sw = shockwaves[i];
      sw.life -= dt * 2.2;
      if (sw.life <= 0) {
        shockwaveGroup.remove(sw.mesh);
        sw.mesh.geometry.dispose();
        sw.mesh.material.dispose();
        shockwaves.splice(i, 1);
      } else {
        anyShockwave = true;
        const sc = 1 + (1 - sw.life) * 4.5;
        sw.mesh.scale.set(sc, sc, 1);
        sw.mesh.material.opacity = sw.life * 0.8;
      }
    }

    if (rimLight) rimLight.intensity = (1.2 + realEnergy * 1.7) * (0.6 + norm * 0.4);
    renderer.render(scene, camera);
  }

  const camSettling = Math.abs(targetYaw - orbitYaw) > 0.002
    || Math.abs(targetPitch - orbitPitch) > 0.002
    || Math.abs(targetZoom - orbitZoom) > 0.002;
  const lightSettling = Math.abs(targetNx - smoothNx) > 0.003 || Math.abs(targetNy - smoothNy) > 0.003;
  if (dirtyFrames > 0) dirtyFrames--;
  if (audio.isPlaying || autoOrbit || anyBeatMoving || anyShockwave || camSettling || lightSettling || dirtyFrames > 0 || (waveMesh && norm > 0)) {
    rafId = requestAnimationFrame(renderLoop);
  }
}

function bindGlobalListeners() {
  if (listenersBound) return;
  listenersBound = true;

  window.addEventListener('resize', () => {
    resizeRenderer();
    if (depthPct > 0) wake(12);
  }, { passive: true });

  window.addEventListener('deviceorientation', (e) => {
    if (depthPct <= 0 || tiltLocked || isSuppressed()) return;
    if (typeof e.gamma !== 'number' || typeof e.beta !== 'number') return;
    gyroActive = true;
    targetNx = Math.max(0.05, Math.min(0.95, 0.5 + (e.gamma / 42) * 0.45));
    targetNy = Math.max(0.05, Math.min(0.95, 0.5 + ((e.beta - 38) / 42) * 0.45));
    wake(16);
  }, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopLoop();
    else if (depthPct > 0 && !isSuppressed()) wake(12);
  });

  document.addEventListener('themeapplied', (e) => {
    activeTheme = e.detail?.themeName || AppState.getCurrentTheme?.() || 'default';
    applyDepthCSS();
    if (depthPct > 0 && !isSuppressed() && renderer) {
      buildThemeWorld(activeTheme);
      sync3DBeatBlocks(true);
      wake(24);
    }
  });

  document.addEventListener('metronometrackbeat', (e) => {
    const d = e.detail || {};
    if (d.stopped) { clear3DPlayheads(); return; }
    trigger3DBeatPulse(d.trackIndex, d.bar, d.beat);
  });

  for (const ev of ['trackselectionchanged', 'barstructurechanged', 'historyapplied', 'appstatechange']) {
    document.addEventListener(ev, () => schedule3DSequencerSync());
  }
  AppState.subscribeMusicalMutations?.(() => schedule3DSequencerSync());

  // Observe track wrapper DOM mutations so ANY added track, bar, or beat syncs immediately!
  const tracksRoot = document.getElementById('all-tracks-wrapper');
  if (tracksRoot && typeof MutationObserver !== 'undefined') {
    const mo = new MutationObserver(() => schedule3DSequencerSync());
    mo.observe(tracksRoot, { childList: true, subtree: true });
  }

  visualBus.subscribePointer(() => {
    gyroActive = false;
    if (depthPct > 0 && !isSuppressed()) wake(18);
  });
  visualBus.subscribeBeat(() => {
    if (depthPct > 0 && !isSuppressed()) wake(24);
  });
}

export async function set3DDepth(nextPct, { persist = true } = {}) {
  depthPct = persist ? save3DDepthPref(nextPct) : Math.max(0, Math.min(100, Math.round(Number(nextPct) || 0)));
  activeTheme = AppState.getCurrentTheme?.() || document.body?.dataset?.plate || 'default';
  bindGlobalListeners();
  applyDepthCSS();
  controlsApi?.sync(depthPct);

  if (depthPct <= 0 || isSuppressed()) {
    stopLoop();
    return depthPct;
  }

  updateUnifiedLightCSS(depthPct / 100);
  const mod = await ensureThree();
  if (!mod || !ensureRenderer()) {
    applyDepthCSS();
    wake(16);
    return depthPct;
  }

  applyDepthCSS();
  requestAnimationFrame(() => resizeRenderer());
  buildThemeWorld(activeTheme);
  sync3DBeatBlocks(true);
  wake(30);
  return depthPct;
}

export function set3DTiltLocked(locked) {
  tiltLocked = Boolean(locked);
  saveTiltLockPref(tiltLocked);
  applyDepthCSS();
  controlsApi?.sync(depthPct);
  if (depthPct > 0) {
    updateUnifiedLightCSS(depthPct / 100);
    wake(16);
  }
}

export function get3DDepth() {
  return depthPct;
}

/** Mount the 3D Scene depth slider + presets + Lock Tilt toggle at the bottom of #theme-menu */
export function mount3DStageControls(themeMenu) {
  if (!themeMenu || themeMenu.querySelector('.theme-3d-controls')) {
    return controlsApi || { sync() {}, getDepth: () => depthPct };
  }

  tiltLocked = loadTiltLockPref();

  const section = document.createElement('div');
  section.className = 'theme-3d-controls';
  section.setAttribute('role', 'group');
  section.setAttribute('aria-label', '3D scene depth');

  const head = document.createElement('div');
  head.className = 'theme-3d-head';

  const label = document.createElement('label');
  label.htmlFor = 'theme-3d-depth-slider';
  label.className = 'theme-3d-label';
  label.textContent = '3D Scene:';

  const headRight = document.createElement('div');
  headRight.className = 'theme-3d-head-right';

  const lockBtn = document.createElement('button');
  lockBtn.type = 'button';
  lockBtn.id = 'theme-3d-lock-btn';
  lockBtn.className = 'theme-3d-lock-btn';
  lockBtn.title = 'Lock or unlock interactive 3D deck tilt';
  lockBtn.setAttribute('aria-pressed', String(tiltLocked));
  lockBtn.textContent = tiltLocked ? '🔒 Tilt' : '🔓 Tilt';
  lockBtn.addEventListener('click', () => set3DTiltLocked(!tiltLocked));

  const readout = document.createElement('output');
  readout.className = 'theme-3d-readout';
  readout.htmlFor = 'theme-3d-depth-slider';
  readout.textContent = 'Off';

  headRight.append(lockBtn, readout);
  head.append(label, headRight);

  const slider = document.createElement('input');
  slider.type = 'range';
  slider.id = 'theme-3d-depth-slider';
  slider.className = 'theme-3d-slider';
  slider.min = '0';
  slider.max = '100';
  slider.step = '1';
  slider.value = '0';
  slider.setAttribute('aria-label', '3D scene intensity percentage');

  const presetRow = document.createElement('div');
  presetRow.className = 'theme-3d-preset-row';
  const presetBtns = [];

  for (const preset of PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'theme-3d-preset-btn';
    btn.dataset.depthPreset = String(preset.val);
    btn.textContent = preset.label;
    btn.addEventListener('click', () => { void set3DDepth(preset.val); });
    presetRow.appendChild(btn);
    presetBtns.push(btn);
  }

  slider.addEventListener('input', () => {
    void set3DDepth(Number(slider.value));
  });

  section.append(head, slider, presetRow);
  themeMenu.appendChild(section);

  const sync = (val = depthPct) => {
    const pct = Math.max(0, Math.min(100, Math.round(Number(val) || 0)));
    if (Number(slider.value) !== pct) slider.value = String(pct);
    slider.style.setProperty('--slider-fill-start', '0%');
    slider.style.setProperty('--slider-fill-end', `${pct}%`);
    readout.textContent = pct === 0 ? 'Off' : `${pct}%`;
    lockBtn.setAttribute('aria-pressed', String(tiltLocked));
    lockBtn.textContent = tiltLocked ? '🔒 Tilt' : '🔓 Tilt';
    lockBtn.hidden = pct === 0;
    for (const btn of presetBtns) {
      const pVal = Number(btn.dataset.depthPreset);
      const isMatch = pVal === 0
        ? pct === 0
        : (pVal === 35 ? (pct > 0 && pct <= 50) : pVal === 70 ? (pct > 50 && pct < 90) : pct >= 90);
      btn.setAttribute('aria-pressed', String(isMatch));
    }
  };

  controlsApi = { sync, getDepth: () => depthPct };
  const initial = load3DDepthPref();
  sync(initial);
  if (initial > 0) {
    void set3DDepth(initial, { persist: false });
  } else {
    bindGlobalListeners();
    applyDepthCSS();
  }

  return controlsApi;
}

if (typeof window !== 'undefined') {
  window.__metro3DStage = {
    set3DDepth,
    set3DTiltLocked,
    get3DDepth,
    sync3DBeatBlocks,
    getStats: () => ({
      tracks: trackScanners.size,
      beats: beatLookup.size,
      hitMeshes: beatHitMeshes.length,
      cameraPreset: activeCamPreset,
      expanded: expandedStage,
    }),
  };
}
