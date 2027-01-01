/**
 * theme3DStage.js
 * Full-Depth Hybrid Three.js 3D Stage & Multi-Layer UI Extrusion Engine:
 *  - Bottom-of-theme-drawer 3D Scene slider (0%–100%) + Off/Subtle/Studio/Full 3D presets + Lock Tilt toggle.
 *  - Projects real DOM .track / .global-app-controls cards into Three.js world space as lit,
 *    bump-mapped, shadow-casting 3D extruded pedestals with theme-colored underglow!
 *  - Synchronizes a single unified moving light source (pointer / mobile gyroscope) across BOTH
 *    Three.js PCFSoftShadowMap lights AND CSS custom properties (--d3-card-rx/ry, --d3-sx/sy,
 *    --d3-lx/ly) so every card, button, slider cap, and beat keycap shares true 3D tilt,
 *    extruded side walls, dynamic specular glare, and opposing cast shadows!
 *  - Builds dramatic peripheral 3D worlds + bump-mapped geometry + floating depth particles for all 18 themes.
 *  - Real beat hits launch synchronized 3D beat pillars + expanding floor shockwave rings
 *    strictly on real playback & real Web Audio energy (0% idle CPU/GPU at Off, zero fake audio bounce).
 */

import AppState from './appState.js';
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

let THREE = null;
let threePromise = null;
let depthPct = 0;
let tiltLocked = false;
let activeTheme = 'default';

let canvasEl = null;
let renderer = null;
let scene = null;
let camera = null;
let worldGroup = null;
let pedestalGroup = null;
let beatGroup = null;
let shockwaveGroup = null;
let keyLight = null;
let fillLight = null;
let rimLight = null;
let ambientLight = null;
let textureLoader = null;
const textureCache = new Map();

let beatMeshes = [];
let beatStates = [];
let pedestalPool = [];
let shockwaves = [];
let worldAnimatedNodes = [];
let waveMesh = null;
let waveBasePos = null;
let particleCloud = null;

let rafId = null;
let lastFrameMs = 0;
let phaseSec = 0;
let smoothNx = 0.5;
let smoothNy = 0.5;
let targetNx = 0.5;
let targetNy = 0.5;
let gyroActive = false;
let dirtyFrames = 0;
let webglFailed = false;
let listenersBound = false;
let controlsApi = null;
let domSyncTimer = 0;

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

function ensureRenderer() {
  if (renderer || webglFailed || !THREE) return Boolean(renderer);
  try {
    canvasEl = document.getElementById('theme-3d-stage-canvas');
    if (!canvasEl) {
      canvasEl = document.createElement('canvas');
      canvasEl.id = 'theme-3d-stage-canvas';
      canvasEl.setAttribute('aria-hidden', 'true');
      const osc = document.getElementById('background-oscilloscope');
      if (osc && osc.parentNode) osc.before(canvasEl);
      else document.body.prepend(canvasEl);
    }

    renderer = new THREE.WebGLRenderer({
      canvas: canvasEl,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(1.75, Math.max(1, window.devicePixelRatio || 1)));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(48, Math.max(0.1, window.innerWidth / Math.max(1, window.innerHeight)), 0.1, 220);
    camera.position.set(0, 5.2, 14.2);
    camera.lookAt(0, 0, -2);

    ambientLight = new THREE.AmbientLight(0xffffff, 0.72);
    keyLight = new THREE.DirectionalLight(0xffffff, 1.55);
    keyLight.position.set(8, 15, 11);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 48;
    const d = 18;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0008;

    fillLight = new THREE.PointLight(0x66ccff, 1.4, 52);
    fillLight.position.set(-12, 6, 7);
    rimLight = new THREE.PointLight(0xff66cc, 1.5, 52);
    rimLight.position.set(12, 6, -8);
    scene.add(ambientLight, keyLight, fillLight, rimLight);

    worldGroup = new THREE.Group();
    pedestalGroup = new THREE.Group();
    beatGroup = new THREE.Group();
    shockwaveGroup = new THREE.Group();
    scene.add(worldGroup, pedestalGroup, beatGroup, shockwaveGroup);

    textureLoader = new THREE.TextureLoader();
    return true;
  } catch (err) {
    console.warn('Theme3DStage: WebGL renderer creation failed.', err);
    webglFailed = true;
    return false;
  }
}

/** Convert screen pixel coordinates to a 3D point on a plane at world Z */
function screenToWorldAtZ(px, py, targetZ = 0) {
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  const ndcX = (px / w) * 2 - 1;
  const ndcY = -(py / h) * 2 + 1;
  const vec = new THREE.Vector3(ndcX, ndcY, 0.5).unproject(camera);
  const dir = vec.sub(camera.position).normalize();
  if (Math.abs(dir.z) < 0.0001) return new THREE.Vector3(0, 0, targetZ);
  const t = (targetZ - camera.position.z) / dir.z;
  return camera.position.clone().add(dir.multiplyScalar(t));
}

/** Build theme-specific peripheral 3D world + bump-mapped architecture + floating particles */
function buildThemeWorld(themeName) {
  if (!THREE || !worldGroup || !scene) return;
  disposeGroup(worldGroup);
  disposeGroup(pedestalGroup);
  pedestalPool = [];
  worldAnimatedNodes = [];
  waveMesh = null;
  waveBasePos = null;
  particleCloud = null;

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

  scene.fog = new THREE.FogExp2(cBg, isDarkTheme ? 0.019 : 0.015);

  ambientLight.color.copy(isDarkTheme ? cBg.clone().lerp(new THREE.Color(0xffffff), 0.48) : new THREE.Color(0xffffff));
  ambientLight.intensity = isDarkTheme ? 0.72 : 0.94;
  keyLight.color.copy(skin === 'synthwave' ? cAccent : skin === 'evangelion01' ? new THREE.Color(0xff9a2e) : new THREE.Color(0xffffff));
  keyLight.intensity = isDarkTheme ? 1.65 : 1.3;
  fillLight.color.copy(cMain);
  fillLight.intensity = isDarkTheme ? 1.85 : 1.05;
  rimLight.color.copy(cAccent);
  rimLight.intensity = isDarkTheme ? 1.95 : 1.15;

  const floorTex = loadThemeTexture(themeName, '', 7);
  const cardTex = loadThemeTexture(themeName, 'card', 3);

  const addFloor = (color, roughness = 0.72, metalness = 0.18, opacity = 0.94) => {
    const geo = new THREE.PlaneGeometry(90, 90, 1, 1);
    const mat = new THREE.MeshStandardMaterial({
      color,
      map: floorTex || null,
      bumpMap: floorTex || null,
      bumpScale: 0.16,
      roughness,
      metalness,
      transparent: opacity < 1,
      opacity,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = -4.2;
    mesh.receiveShadow = true;
    worldGroup.add(mesh);
    return mesh;
  };

  // Floating atmospheric 3D depth particles around the stage perimeter (every theme!)
  const pCount = skin === 'dark' ? 360 : 120;
  const pArr = new Float32Array(pCount * 3);
  for (let i = 0; i < pCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    pArr[i * 3] = skin === 'dark' ? (Math.random() - 0.5) * 58 : side * (6 + Math.random() * 14);
    pArr[i * 3 + 1] = -3 + Math.random() * 16;
    pArr[i * 3 + 2] = 6 - Math.random() * 34;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pArr, 3));
  const pColor = skin === 'dark' ? 0xc2e6ff
    : skin === 'synthwave' ? 0x00f5ff
    : skin === 'evangelion01' ? 0xff8c1a
    : skin === 'spiderMan' ? 0xe0f0ff
    : skin === 'helloKitty' ? 0xff7eb3
    : cAccent;
  particleCloud = new THREE.Points(
    pGeo,
    new THREE.PointsMaterial({ color: pColor, size: skin === 'dark' ? 0.24 : 0.18, transparent: true, opacity: 0.72 })
  );
  worldGroup.add(particleCloud);
  worldAnimatedNodes.push({ node: particleCloud, type: 'spinY', speed: 0.025, audioGain: 0.08 });

  if (skin === 'synthwave') {
    addFloor(new THREE.Color(0x0d0424), 0.48, 0.42, 0.96);
    const grid = new THREE.GridHelper(72, 36, 0x00f5ff, 0xff2ad4);
    grid.position.y = -4.16;
    worldGroup.add(grid);

    const sun = new THREE.Mesh(
      new THREE.CircleGeometry(7.2, 40),
      new THREE.MeshBasicMaterial({ color: 0xff3da6, transparent: true, opacity: 0.78 })
    );
    sun.position.set(0, 4.6, -24);
    worldGroup.add(sun);
    worldAnimatedNodes.push({ node: sun, type: 'pulseScale', baseScale: 1, audioGain: 0.16 });

    // Flanking peripheral laser towers + wireframe synth peaks framing the viewport
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const peak = new THREE.Mesh(
          new THREE.ConeGeometry(5.6, 8.8 + i * 1.4, 5),
          new THREE.MeshStandardMaterial({
            color: 0x1b0742,
            emissive: side < 0 ? 0x00d8ff : 0xff00d4,
            emissiveIntensity: 0.42,
            wireframe: true,
          })
        );
        peak.position.set(side * (9.5 + i * 2.8), 0.2, 2 - i * 6.8);
        peak.rotation.y = i * 0.6;
        worldGroup.add(peak);
        worldAnimatedNodes.push({ node: peak, type: 'audioLift', baseY: peak.position.y, audioGain: 0.9 + i * 0.2 });
      }
    }
  } else if (skin === 'spiderMan') {
    addFloor(new THREE.Color(0x091630), 0.28, 0.72, 0.96);
    const towerMat = new THREE.MeshStandardMaterial({
      color: 0x143570,
      map: floorTex || null,
      bumpMap: floorTex || null,
      bumpScale: 0.18,
      roughness: 0.2,
      metalness: 0.78,
      emissive: 0x0b1c3e,
      emissiveIntensity: 0.42,
    });
    const litMat = new THREE.MeshBasicMaterial({ color: 0xffe099, transparent: true, opacity: 0.8 });
    const towers = [
      [-10.2, 1.5, 3.6, 22, 3.6], [10.2, 1.5, 3.6, 24, 3.6],
      [-12.5, -7.5, 4.4, 26, 4.4], [12.5, -7.5, 4.4, 25, 4.4],
      [-9.0, -17.0, 5.2, 30, 5.2], [9.0, -17.0, 5.2, 29, 5.2],
    ];
    for (const [x, z, w, h, d] of towers) {
      const bldg = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), towerMat);
      bldg.position.set(x, h / 2 - 4.4, z);
      bldg.castShadow = true;
      bldg.receiveShadow = true;
      worldGroup.add(bldg);
      for (let wy = 0; wy < 6; wy++) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.34, d + 0.08), litMat);
        band.position.set(x, -1.2 + wy * 2.8, z);
        worldGroup.add(band);
      }
    }
    // Foreground + mid-ground 3D tensile silk cables framing the UI!
    const webMat = new THREE.LineBasicMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0.65 });
    for (let i = 0; i < 8; i++) {
      const y = -2.2 + i * 1.35;
      const z = 4 - i * 2.4;
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(-11, y + 1.5, z),
        new THREE.Vector3(0, y - 0.95, z + 1.1),
        new THREE.Vector3(11, y + 1.2, z)
      );
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(22)), webMat);
      worldGroup.add(line);
      worldAnimatedNodes.push({ node: line, type: 'audioLift', baseY: 0, audioGain: 0.28 });
    }
  } else if (skin === 'evangelion01') {
    addFloor(new THREE.Color(0x161224), 0.52, 0.58, 0.96);
    const hexRingMat = new THREE.MeshStandardMaterial({
      color: 0xff8a1e,
      emissive: 0xff6a00,
      emissiveIntensity: 0.72,
      roughness: 0.25,
      metalness: 0.5,
      wireframe: true,
    });
    for (let i = 0; i < 4; i++) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(4.8 + i * 2.4, 5.2 + i * 2.4, 8), hexRingMat);
      ring.position.set(0, 1.2, -10 - i * 3.0);
      ring.rotation.z = (i * Math.PI) / 8;
      worldGroup.add(ring);
      worldAnimatedNodes.push({ node: ring, type: 'spinZ', speed: (i % 2 === 0 ? 1 : -1) * (0.14 + i * 0.04), audioGain: 0.38 });
    }
    const pylonMat = new THREE.MeshStandardMaterial({
      color: 0x2c3240,
      map: cardTex || floorTex || null,
      bumpMap: cardTex || floorTex || null,
      bumpScale: 0.16,
      roughness: 0.42,
      metalness: 0.76,
    });
    const neonStripMat = new THREE.MeshBasicMaterial({ color: 0x8dff2a });
    const amberStripMat = new THREE.MeshBasicMaterial({ color: 0xff8a1e });
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(1.6, 14, 2.0), pylonMat);
        pylon.position.set(side * (11.4 + i * 2.0), 2.2, 0.5 - i * 5.8);
        pylon.castShadow = true;
        pylon.receiveShadow = true;
        worldGroup.add(pylon);
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 13.2, 2.06), i % 2 === 0 ? neonStripMat : amberStripMat);
        strip.position.set(pylon.position.x - side * 0.78, 2.2, pylon.position.z);
        worldGroup.add(strip);
      }
    }
  } else if (skin === 'nierAutomata') {
    addFloor(cBg.clone().lerp(new THREE.Color(0xc8c2aa), 0.32), 0.8, 0.14, 0.95);
    const slabMat = new THREE.MeshStandardMaterial({
      color: cHigh,
      map: cardTex || floorTex || null,
      bumpMap: cardTex || floorTex || null,
      bumpScale: 0.14,
      roughness: 0.65,
      metalness: 0.2,
    });
    const ringMat = new THREE.MeshBasicMaterial({ color: cMain, transparent: true, opacity: 0.62, wireframe: true });
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const slab = new THREE.Mesh(new THREE.BoxGeometry(1.6, 9.5 + (i % 2) * 3, 0.7), slabMat);
      slab.position.set(Math.cos(ang) * 11.2, 1.5, -5 + Math.sin(ang) * 7.2);
      slab.rotation.y = -ang;
      slab.castShadow = true;
      worldGroup.add(slab);
    }
    const hudRing = new THREE.Mesh(new THREE.TorusGeometry(7.2, 0.08, 10, 64), ringMat);
    hudRing.position.set(0, 1.6, -10);
    worldGroup.add(hudRing);
    worldAnimatedNodes.push({ node: hudRing, type: 'spinZ', speed: 0.12, audioGain: 0.28 });
  } else if (skin === 'beach') {
    const waveGeo = new THREE.PlaneGeometry(74, 54, 38, 28);
    waveGeo.rotateX(-Math.PI / 2);
    waveBasePos = new Float32Array(waveGeo.attributes.position.array);
    const waveMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0x0d96bc),
      roughness: 0.18,
      metalness: 0.38,
      transparent: true,
      opacity: 0.88,
      flatShading: true,
    });
    waveMesh = new THREE.Mesh(waveGeo, waveMat);
    waveMesh.position.set(0, -3.9, -2);
    waveMesh.receiveShadow = true;
    worldGroup.add(waveMesh);

    const sun = new THREE.Mesh(
      new THREE.SphereGeometry(3.8, 24, 24),
      new THREE.MeshBasicMaterial({ color: 0xffcc6e, transparent: true, opacity: 0.88 })
    );
    sun.position.set(8.5, 7.2, -24);
    worldGroup.add(sun);
  } else if (skin === 'dark') {
    addFloor(new THREE.Color(0x080d1a), 0.68, 0.34, 0.94);
    for (let i = 0; i < 3; i++) {
      const arm = new THREE.Mesh(
        new THREE.TorusGeometry(6.2 + i * 2.2, 0.07, 10, 64),
        new THREE.MeshStandardMaterial({ color: i === 1 ? 0xfde047 : 0x88cfff, emissive: 0x3b82f6, emissiveIntensity: 0.42 })
      );
      arm.position.set(0, 1.8, -12);
      arm.rotation.set(0.4 + i * 0.5, i * 0.7, 0);
      worldGroup.add(arm);
      worldAnimatedNodes.push({ node: arm, type: 'spinY', speed: (i % 2 ? -1 : 1) * 0.11, audioGain: 0.22 });
    }
  } else if (skin === 'gundam') {
    addFloor(new THREE.Color(0xdbe2ea), 0.48, 0.58, 0.95);
    const trussMat = new THREE.MeshStandardMaterial({
      color: 0x0050a0,
      map: cardTex || null,
      bumpMap: cardTex || null,
      bumpScale: 0.16,
      metalness: 0.68,
      roughness: 0.32,
    });
    const warnMat = new THREE.MeshStandardMaterial({ color: 0xd49b00, metalness: 0.42, roughness: 0.4 });
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const frame = new THREE.Mesh(new THREE.BoxGeometry(1.5, 14, 1.5), trussMat);
        frame.position.set(side * (9.5 + i * 1.8), 2.8, 2 - i * 6.5);
        frame.castShadow = true;
        worldGroup.add(frame);
        const bar = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.75, 1.7), warnMat);
        bar.position.set(frame.position.x, -2.0, frame.position.z);
        worldGroup.add(bar);
      }
    }
    const servoRing = new THREE.Mesh(
      new THREE.TorusGeometry(6.8, 0.09, 12, 48),
      new THREE.MeshBasicMaterial({ color: 0xcc0000, transparent: true, opacity: 0.6 })
    );
    servoRing.position.set(0, 2.2, -12);
    worldGroup.add(servoRing);
    worldAnimatedNodes.push({ node: servoRing, type: 'spinZ', speed: 0.16, audioGain: 0.32 });
  } else if (skin === 'helloKitty') {
    addFloor(new THREE.Color(0xffd7e6), 0.85, 0.05, 0.95);
    const knotMat = new THREE.MeshStandardMaterial({ color: 0xff4d88, roughness: 0.28, metalness: 0.12 });
    const pearlMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.16, metalness: 0.28 });
    for (const side of [-1, 1]) {
      const bow = new THREE.Mesh(new THREE.TorusKnotGeometry(2.0, 0.46, 48, 10, 2, 3), knotMat);
      bow.position.set(side * 8.6, 2.4, -4);
      bow.castShadow = true;
      worldGroup.add(bow);
      worldAnimatedNodes.push({ node: bow, type: 'spinY', speed: side * 0.22, audioGain: 0.26 });
    }
    for (let i = 0; i < 12; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.48, 16, 16), pearlMat);
      pearl.position.set(side * (7.5 + (i % 3) * 2.2), -1.0 + (i % 4) * 1.8, 3 - i * 1.6);
      pearl.castShadow = true;
      worldGroup.add(pearl);
      worldAnimatedNodes.push({ node: pearl, type: 'audioLift', baseY: pearl.position.y, audioGain: 0.55 });
    }
  } else if (skin === 'iceCream') {
    addFloor(new THREE.Color(0xe9c492), 0.86, 0.05, 0.95);
    const grid = new THREE.GridHelper(68, 34, 0xb87b3e, 0xd49d60);
    grid.position.y = -4.16;
    worldGroup.add(grid);
    const scoopColors = [0xffa6c9, 0x9ef0d4, 0xfff0a8, 0xd7b3ff];
    for (let i = 0; i < 8; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const scoop = new THREE.Mesh(
        new THREE.SphereGeometry(1.45 + (i % 2) * 0.4, 20, 20),
        new THREE.MeshStandardMaterial({ color: scoopColors[i % scoopColors.length], roughness: 0.62 })
      );
      scoop.position.set(side * (8.2 + (i % 3) * 2.1), -0.6 + (i % 3) * 1.8, 2 - Math.floor(i / 2) * 4.5);
      scoop.castShadow = true;
      worldGroup.add(scoop);
      worldAnimatedNodes.push({ node: scoop, type: 'audioLift', baseY: scoop.position.y, audioGain: 0.48 });
    }
  } else {
    addFloor(cBg.clone().lerp(cHigh, isDarkTheme ? 0.14 : 0.24), 0.7, isDarkTheme ? 0.48 : 0.16, 0.95);
    const grid = new THREE.GridHelper(64, 32, cMain, cAlt1);
    grid.position.y = -4.16;
    grid.material.transparent = true;
    grid.material.opacity = isDarkTheme ? 0.42 : 0.26;
    worldGroup.add(grid);

    const shapeMatA = new THREE.MeshStandardMaterial({
      color: cMain,
      map: cardTex || null,
      bumpMap: cardTex || null,
      bumpScale: 0.16,
      roughness: skin === 'tuxedo' ? 0.2 : 0.55,
      metalness: skin === 'tuxedo' || skin === 'hiVis' ? 0.58 : 0.16,
    });
    const shapeMatB = new THREE.MeshStandardMaterial({
      color: cAccent,
      roughness: 0.38,
      metalness: 0.24,
    });

    const geometries = skin === 'colorblind' || skin === 'random'
      ? [new THREE.OctahedronGeometry(1.5), new THREE.ConeGeometry(1.3, 2.8, 6), new THREE.TorusGeometry(1.2, 0.35, 12, 24)]
      : skin === 'comicBook' || skin === 'manga'
        ? [new THREE.BoxGeometry(2.2, 7.2, 2.2), new THREE.BoxGeometry(1.7, 5.0, 1.7)]
        : [new THREE.IcosahedronGeometry(1.5, 0), new THREE.CylinderGeometry(1.0, 1.2, 7.5, 8)];

    for (let i = 0; i < 8; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const rank = Math.floor(i / 2);
      const geo = geometries[i % geometries.length].clone();
      const mesh = new THREE.Mesh(geo, i % 2 === 0 ? shapeMatA : shapeMatB);
      mesh.position.set(side * (8.8 + rank * 2.2), 0.6 + (rank % 2) * 1.4, 3 - rank * 5.2);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      worldGroup.add(mesh);
      if (skin === 'comicBook' || skin === 'manga') {
        mesh.add(new THREE.LineSegments(
          new THREE.EdgesGeometry(geo),
          new THREE.LineBasicMaterial({ color: 0x111115 })
        ));
      }
      worldAnimatedNodes.push({
        node: mesh,
        type: i % 2 === 0 ? 'spinY' : 'audioLift',
        baseY: mesh.position.y,
        speed: side * 0.16,
        audioGain: 0.55,
      });
    }
  }
}

/** Synchronize real Three.js extruded 3D pedestals behind visible DOM cards! */
function syncDOMPedestals(norm) {
  if (!THREE || !pedestalGroup || !camera || norm <= 0) return;

  const domCards = [...document.querySelectorAll('#all-tracks-wrapper > .track:not(.mt-filtered-out), .global-app-controls')].slice(0, 6);
  const p = readThemePalette();
  const cMain = makeColor(p.main, 0x00b430);
  const cAccent = makeColor(p.accent, 0xff9800);
  const cardTex = loadThemeTexture(activeTheme, 'card', 2);

  // Grow pool lazily
  while (pedestalPool.length < domCards.length) {
    const bodyGeo = new THREE.BoxGeometry(1, 1, 1);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: cMain.clone().multiplyScalar(0.65),
      map: cardTex || null,
      bumpMap: cardTex || null,
      bumpScale: 0.12,
      roughness: 0.42,
      metalness: 0.32,
      emissive: cAccent,
      emissiveIntensity: 0.18,
    });
    const mesh = new THREE.Mesh(bodyGeo, bodyMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const rim = new THREE.LineSegments(
      new THREE.EdgesGeometry(bodyGeo),
      new THREE.LineBasicMaterial({ color: cAccent, transparent: true, opacity: 0.65 })
    );
    mesh.add(rim);
    pedestalGroup.add(mesh);
    pedestalPool.push({ mesh, rim });
  }

  const planeZ = -2.4;
  const extrudeDepth = 0.3 + norm * 1.1;
  const tiltRx = tiltLocked ? 0 : ((0.5 - smoothNy) * 0.14 + 0.06) * norm;
  const tiltRy = tiltLocked ? 0 : (smoothNx - 0.5) * 0.15 * norm;

  for (let i = 0; i < pedestalPool.length; i++) {
    const entry = pedestalPool[i];
    const el = domCards[i];
    if (!el) {
      entry.mesh.visible = false;
      continue;
    }
    const r = el.getBoundingClientRect();
    if (r.width < 20 || r.height < 20 || r.bottom < 0 || r.top > window.innerHeight) {
      entry.mesh.visible = false;
      continue;
    }
    const tl = screenToWorldAtZ(r.left, r.top, planeZ);
    const br = screenToWorldAtZ(r.right, r.bottom, planeZ);
    const w3 = Math.max(0.5, Math.abs(br.x - tl.x) * 0.94);
    const h3 = Math.max(0.4, Math.abs(tl.y - br.y) * 0.92);
    const cx = (tl.x + br.x) * 0.5;
    const cy = (tl.y + br.y) * 0.5;

    entry.mesh.visible = true;
    entry.mesh.position.set(cx, cy, planeZ - extrudeDepth * 0.6);
    entry.mesh.scale.set(w3, h3, extrudeDepth);
    entry.mesh.rotation.set(tiltRx, tiltRy, 0);
    entry.mesh.material.color.copy(cMain).multiplyScalar(0.32);
    entry.mesh.material.emissive.copy(cAccent);
    entry.mesh.material.emissiveIntensity = 0.1 + norm * 0.16;
    entry.rim.material.color.copy(cAccent);
    entry.rim.material.opacity = 0.28 + norm * 0.34;
  }
}

/** Rebuild live 3D beat blocks matching the selected track's current bar */
export function sync3DBeatBlocks() {
  if (!THREE || !beatGroup) return;
  disposeGroup(beatGroup);
  beatMeshes = [];
  beatStates = [];

  const tracks = AppState.getTracks?.() || [];
  const tIdx = Math.max(0, Math.min(tracks.length - 1, AppState.getSelectedTrackIndex?.() || 0));
  const track = tracks[tIdx];
  const bIdx = Math.max(0, Math.min((track?.barSettings?.length || 1) - 1, AppState.getSelectedBarIndexInContainer?.() || 0));
  const bar = track?.barSettings?.[bIdx];
  if (!bar) return;

  const slots = getVisualBeatSlots(bar);
  const count = Math.max(1, Math.min(32, slots.length));
  const p = readThemePalette();
  const cMain = makeColor(p.main, 0x00b430);
  const cAccent = makeColor(p.accent, 0xff9800);
  const cHigh = makeColor(p.highlight, 0x90e0a0);
  const cAlt1 = makeColor(p.alt1, 0x4682b4);
  const btnTex = loadThemeTexture(activeTheme, 'btn', 1);

  const totalSpan = Math.min(18, Math.max(8.5, count * 1.25));
  const spacing = totalSpan / count;
  const blockW = Math.max(0.28, spacing * 0.72);
  const rests = new Set(bar.rests || []);
  const velocities = bar.velocities || {};

  for (let i = 0; i < count; i++) {
    const slot = slots[i];
    const isRest = rests.has(slot.index);
    const vel = velocities[slot.index] ?? (slot.mainBeat ? 0.9 : 0.65);
    const isAccent = !isRest && vel >= 0.95;
    const baseH = isRest ? 0.25 : isAccent ? 1.45 : slot.mainBeat ? 1.05 : 0.68;
    const baseColor = isRest ? cAlt1.clone().multiplyScalar(0.45) : isAccent ? cAccent : slot.mainBeat ? cMain : cHigh;

    const geo = new THREE.BoxGeometry(blockW, baseH, 1.05);
    const mat = new THREE.MeshStandardMaterial({
      color: baseColor,
      map: btnTex || null,
      bumpMap: btnTex || null,
      bumpScale: 0.1,
      emissive: baseColor,
      emissiveIntensity: isRest ? 0.04 : 0.22,
      roughness: 0.3,
      metalness: 0.26,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const x = -totalSpan / 2 + spacing * (i + 0.5);
    const baseY = -4.15 + baseH / 2;
    mesh.position.set(x, baseY, 2.2);
    beatGroup.add(mesh);

    beatMeshes.push(mesh);
    beatStates.push({ baseY, baseH, x, pulse: 0, isRest });
  }
  wake(10);
}

function spawnBeatShockwave(x, colorHex) {
  if (!THREE || !shockwaveGroup) return;
  if (shockwaves.length >= 6) {
    const oldest = shockwaves.shift();
    shockwaveGroup.remove(oldest.mesh);
    oldest.mesh.geometry.dispose();
    oldest.mesh.material.dispose();
  }
  const geo = new THREE.RingGeometry(0.45, 0.72, 28);
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.78,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, -4.1, 2.2);
  shockwaveGroup.add(mesh);
  shockwaves.push({ mesh, life: 1 });
}

function trigger3DBeatPulse(beatIndex) {
  if (!beatStates.length || depthPct <= 0 || isSuppressed()) return;
  const idx = ((Number(beatIndex) || 0) % beatStates.length + beatStates.length) % beatStates.length;
  const st = beatStates[idx];
  if (st && !st.isRest) {
    st.pulse = 1;
    const p = readThemePalette();
    spawnBeatShockwave(st.x, makeColor(p.accent, 0xff9800));
    wake(40);
  }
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
  if (canvasEl) {
    const show = norm > 0 && !webglFailed;
    canvasEl.style.display = show ? 'block' : 'none';
    canvasEl.style.opacity = show ? String(Math.min(1, 0.35 + norm * 0.65)) : '0';
  }
}

function updateUnifiedLightCSS(norm) {
  const root = document.documentElement;
  const tiltMul = tiltLocked ? 0 : 1;
  // Base hardware console incline (3.5deg -> 9.5deg) + live pointer/gyro tilt!
  const cardRx = ((4.5 * norm) + (0.5 - smoothNy) * 11 * norm) * tiltMul;
  const cardRy = ((smoothNx - 0.5) * 13 * norm) * tiltMul;
  // Cast shadow pushes strictly OPPOSITE the light hotspot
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

  // Unified light & tilt target from pointer or mobile gyroscope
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

  // Sync unified light vector to CSS custom properties for ALL DOM cards/buttons/beats
  updateUnifiedLightCSS(norm);

  let anyBeatMoving = false;
  let anyShockwave = false;

  if (renderer && scene && camera) {
    // Move unified Three.js key light to match DOM specular hotspot
    if (keyLight) {
      keyLight.position.set((smoothNx - 0.5) * 24, 13 + (0.5 - smoothNy) * 6, 11);
    }

    // Dramatic camera elevation & perspective orbit scaled by slider
    const camOffX = tiltLocked ? 0 : (smoothNx - 0.5) * 4.4 * norm;
    const camOffY = tiltLocked ? 0 : (0.5 - smoothNy) * 2.4 * norm;
    const baseY = 9.2 - norm * 4.8;
    const baseZ = 16.0 - norm * 3.6;
    camera.fov = 40 + norm * 16;
    camera.updateProjectionMatrix();
    camera.position.set(camOffX, baseY + camOffY, baseZ);
    camera.lookAt(0, -1.1 + norm * 0.9, -2.2);

    // Sync DOM-aligned 3D pedestals cleanly (throttled ~15Hz or on move)
    domSyncTimer += dt;
    if (domSyncTimer >= 0.05 || dirtyFrames > 18) {
      domSyncTimer = 0;
      syncDOMPedestals(norm);
    }

    const motionScale = audio.isPlaying ? (1 + realEnergy * 1.35) : 0.22;
    phaseSec += dt * motionScale;

    for (const item of worldAnimatedNodes) {
      if (item.type === 'spinZ') {
        item.node.rotation.z += dt * item.speed * (0.4 + realEnergy * item.audioGain * 4.2);
      } else if (item.type === 'spinY') {
        item.node.rotation.y += dt * item.speed * (0.4 + realEnergy * item.audioGain * 4.2);
      } else if (item.type === 'audioLift') {
        item.node.position.y = item.baseY + realLow * item.audioGain * norm * 2.1;
      } else if (item.type === 'pulseScale') {
        const s = item.baseScale + realLow * item.audioGain * norm;
        item.node.scale.set(s, s, 1);
      }
    }

    if (waveMesh && waveBasePos) {
      const pos = waveMesh.geometry.attributes.position;
      const amp = (0.24 + realLow * 1.05) * norm;
      for (let i = 0; i < pos.count; i++) {
        const bx = waveBasePos[i * 3];
        const bz = waveBasePos[i * 3 + 2];
        pos.setY(i, Math.sin(bx * 0.35 + phaseSec * 1.65) * Math.cos(bz * 0.3 + phaseSec * 1.15) * amp);
      }
      pos.needsUpdate = true;
      waveMesh.geometry.computeVertexNormals();
    }

    for (let i = 0; i < beatMeshes.length; i++) {
      const mesh = beatMeshes[i];
      const st = beatStates[i];
      if (st.pulse > 0.004) {
        st.pulse *= Math.pow(0.045, dt);
        anyBeatMoving = true;
      } else {
        st.pulse = 0;
      }
      const lift = st.pulse * (1.6 + norm * 1.5);
      const scaleY = 1 + st.pulse * (0.55 + norm * 0.75);
      mesh.position.y = st.baseY + lift;
      mesh.scale.set(1 + st.pulse * 0.16, scaleY, 1 + st.pulse * 0.16);
      if (mesh.material) {
        mesh.material.emissiveIntensity = st.isRest ? 0.04 : (0.22 + st.pulse * 1.25 + realEnergy * 0.25);
      }
    }

    // Update expanding floor shockwaves
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const sw = shockwaves[i];
      sw.life -= dt * 2.1;
      if (sw.life <= 0) {
        shockwaveGroup.remove(sw.mesh);
        sw.mesh.geometry.dispose();
        sw.mesh.material.dispose();
        shockwaves.splice(i, 1);
      } else {
        anyShockwave = true;
        const sc = 1 + (1 - sw.life) * (6.5 + norm * 4);
        sw.mesh.scale.set(sc, sc, 1);
        sw.mesh.material.opacity = sw.life * 0.72;
      }
    }

    if (rimLight) rimLight.intensity = (1.1 + realEnergy * 1.6) * (0.55 + norm * 0.45);
    renderer.render(scene, camera);
  }

  const settling = Math.abs(targetNx - smoothNx) > 0.003 || Math.abs(targetNy - smoothNy) > 0.003;
  if (dirtyFrames > 0) dirtyFrames--;
  if (audio.isPlaying || anyBeatMoving || anyShockwave || settling || dirtyFrames > 0 || (waveMesh && norm > 0)) {
    rafId = requestAnimationFrame(renderLoop);
  }
}

function bindGlobalListeners() {
  if (listenersBound) return;
  listenersBound = true;

  window.addEventListener('resize', () => {
    if (renderer && camera) {
      renderer.setPixelRatio(Math.min(1.75, Math.max(1, window.devicePixelRatio || 1)));
      renderer.setSize(window.innerWidth, window.innerHeight, false);
      camera.aspect = Math.max(0.1, window.innerWidth / Math.max(1, window.innerHeight));
      camera.updateProjectionMatrix();
    }
    if (depthPct > 0) wake(12);
  }, { passive: true });

  const onScrollSync = () => {
    if (depthPct > 0 && !isSuppressed()) wake(10);
  };
  window.addEventListener('scroll', onScrollSync, { passive: true });
  document.querySelector('.main-container')?.addEventListener('scroll', onScrollSync, { passive: true });

  // Optional passive gyroscope tilt on mobile devices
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
      sync3DBeatBlocks();
      wake(22);
    }
  });

  document.addEventListener('metronomebeatprogress', (e) => {
    if (e.detail?.stopped) return;
    trigger3DBeatPulse(e.detail?.beat);
  });

  document.addEventListener('trackselectionchanged', () => {
    if (depthPct > 0 && renderer) { sync3DBeatBlocks(); wake(12); }
  });
  document.addEventListener('barstructurechanged', () => {
    if (depthPct > 0 && renderer) { sync3DBeatBlocks(); wake(12); }
  });
  AppState.subscribeMusicalMutations?.(() => {
    if (depthPct > 0 && renderer) { sync3DBeatBlocks(); wake(12); }
  });

  visualBus.subscribePointer(() => {
    gyroActive = false;
    if (depthPct > 0 && !isSuppressed()) wake(20);
  });
  visualBus.subscribeBeat(() => {
    if (depthPct > 0 && !isSuppressed()) wake(26);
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

  buildThemeWorld(activeTheme);
  sync3DBeatBlocks();
  applyDepthCSS();
  wake(28);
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
  window.__metro3DStage = { set3DDepth, set3DTiltLocked, get3DDepth, sync3DBeatBlocks };
}
