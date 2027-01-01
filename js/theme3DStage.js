/**
 * theme3DStage.js
 * Seamless Full-Viewport Three.js 3D World + In-Track Live 3D Beat Sculptures (v263):
 *  - NO separate boxed window: every real .beat-square inside EVERY .bar-visual inside EVERY .track
 *    container on the page becomes a live Three.js 3D sculpture projected pixel-for-pixel at its
 *    exact DOM coordinates — moving, tilting, sinking on rest, towering on accent, splitting into
 *    3D multi-blade sub-pillars on slice, depressing on press, and launching out of the track
 *    toward the viewer on real playback beats!
 *  - 18 bespoke theme lighting rigs (distinct key/fill/rim/hemisphere lights, sweeping spotlights,
 *    volumetric beams, atmospheric particles) + theme-specific 3D flair bursts on real beats
 *    (Synthwave laser sparks, Robot AT-Field octagons, Spider silk glints, Beach aqua ripples,
 *    Ice Cream rainbow sprinkles, Hello Kitty pearlescent stars, Comic/Manga ink flashes, etc.).
 *  - Automatically reflects EVERY added track and EVERY added bar in real time via AppState +
 *    DOM MutationObserver, with scissor-clipping below sticky bars so 3D beats never overlap chrome.
 *  - Zero WebGL overhead at 0% (Off) and zero fake audio bounce when silent.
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

/** Per-theme cinematic lighting rig & flair profile (all 18 themes!) */
const THEME_LIGHTING_PROFILES = {
  synthwave:    { sky: 0x0b0320, fog: 0.018, amb: [0x6e32a8, 0.75], hemi: [0x00f5ff, 0xff2ad4, 0.7], key: [0xff5ce1, 2.0], fill: [0x00f5ff, 2.4], rim: [0xff2ad4, 2.6], flair: 'laser',     metal: 0.55, rough: 0.24 },
  evangelion01: { sky: 0x130d22, fog: 0.017, amb: [0x583c88, 0.72], hemi: [0xff9a2e, 0x8dff2a, 0.65], key: [0xff9e32, 2.1], fill: [0x8dff2a, 2.1], rim: [0xff6a00, 2.5], flair: 'atfield',   metal: 0.72, rough: 0.32 },
  spiderMan:    { sky: 0x071530, fog: 0.016, amb: [0x4c78b8, 0.76], hemi: [0x88c4ff, 0x162b58, 0.72], key: [0xffe4a8, 1.9], fill: [0x2e7cff, 2.0], rim: [0xe61c2e, 2.4], flair: 'silk',      metal: 0.74, rough: 0.16 },
  nierAutomata: { sky: 0xd6d0bc, fog: 0.013, amb: [0xf2eee0, 0.96], hemi: [0xffffff, 0x8c8672, 0.68], key: [0xfff8e6, 1.45], fill: [0xc4b078, 1.0], rim: [0xd4b254, 1.3], flair: 'yorha',     metal: 0.28, rough: 0.58 },
  iceCream:     { sky: 0xf7e1c4, fog: 0.012, amb: [0xfff6ea, 0.98], hemi: [0xffd8ea, 0xc88e52, 0.65], key: [0xfff0d4, 1.45], fill: [0xff8cc6, 1.2], rim: [0x7ce8d0, 1.25], flair: 'sprinkle', metal: 0.1,  rough: 0.54 },
  helloKitty:   { sky: 0xffe0ee, fog: 0.012, amb: [0xfff5fa, 1.0],  hemi: [0xffffff, 0xff9ec4, 0.72], key: [0xfff8fc, 1.4],  fill: [0xff66a3, 1.25], rim: [0x70c8ff, 1.35], flair: 'sparkle',  metal: 0.18, rough: 0.24 },
  gundam:       { sky: 0xdbe3ec, fog: 0.013, amb: [0xeef4fa, 0.92], hemi: [0xffffff, 0x4a6b8c, 0.68], key: [0xffffff, 1.65], fill: [0x0066cc, 1.45], rim: [0xee1c25, 1.6],  flair: 'thruster', metal: 0.68, rough: 0.28 },
  beach:        { sky: 0xa2dff6, fog: 0.011, amb: [0xfff4e0, 0.95], hemi: [0xffe5a8, 0x0d98be, 0.8],  key: [0xffd27d, 1.65], fill: [0x12c2d6, 1.45], rim: [0xff8552, 1.35], flair: 'ripple',   metal: 0.18, rough: 0.36 },
  dark:         { sky: 0x060b18, fog: 0.018, amb: [0x3b5888, 0.72], hemi: [0x88cfff, 0x101830, 0.65], key: [0xdbeeff, 1.75], fill: [0x5ea8ff, 2.0],  rim: [0xfde047, 2.2],  flair: 'star',     metal: 0.56, rough: 0.24 },
  default:      { sky: 0xdcf7e2, fog: 0.012, amb: [0xf4fff6, 0.95], hemi: [0xfff5d6, 0x3b8c52, 0.68], key: [0xfff2cc, 1.5],  fill: [0x22c55e, 1.15], rim: [0xf59e0b, 1.25], flair: 'leaf',     metal: 0.16, rough: 0.52 },
  hiVis:        { sky: 0x0c0e0c, fog: 0.016, amb: [0x444c38, 0.74], hemi: [0xeeff00, 0x00ff44, 0.65], key: [0xf8ff70, 2.0],  fill: [0x00ff66, 2.0],  rim: [0x00ffff, 2.2],  flair: 'sonar',    metal: 0.6,  rough: 0.28 },
  tuxedo:       { sky: 0xeae6dc, fog: 0.013, amb: [0xf8f4ea, 0.92], hemi: [0xfff4d4, 0x26262c, 0.65], key: [0xffe9b0, 1.65], fill: [0xd4af37, 1.35], rim: [0xc81d25, 1.2],  flair: 'gold',     metal: 0.66, rough: 0.2 },
  pastel:       { sky: 0xf4ecff, fog: 0.011, amb: [0xffffff, 1.0],  hemi: [0xf9d8ff, 0xc2e9ff, 0.78], key: [0xfff4ff, 1.35], fill: [0xc084fc, 1.15], rim: [0x38bdf8, 1.2],  flair: 'sparkle',  metal: 0.14, rough: 0.34 },
  colorblind:   { sky: 0xf0f4f8, fog: 0.012, amb: [0xf8fafc, 0.95], hemi: [0xffffff, 0x5c7c99, 0.65], key: [0xffffff, 1.5],  fill: [0x0072b2, 1.25], rim: [0xd55e00, 1.3],  flair: 'ring',     metal: 0.24, rough: 0.44 },
  comicBook:    { sky: 0xfff5d8, fog: 0.011, amb: [0xffffff, 1.0],  hemi: [0xfff0a0, 0x2266ee, 0.62], key: [0xffffff, 1.65], fill: [0xe11d48, 1.3],  rim: [0x2563eb, 1.4],  flair: 'burst',    metal: 0.12, rough: 0.62 },
  manga:        { sky: 0xf2f2f2, fog: 0.012, amb: [0xffffff, 0.98], hemi: [0xffffff, 0x222226, 0.6],  key: [0xffffff, 1.65], fill: [0x44444c, 1.0],  rim: [0xdc143c, 1.75], flair: 'slash',    metal: 0.18, rough: 0.56 },
  arizonaTea:   { sky: 0xcff0ec, fog: 0.012, amb: [0xf0fffd, 0.96], hemi: [0xffd2e2, 0x168a82, 0.72], key: [0xfff2dd, 1.5],  fill: [0x14b8a6, 1.25], rim: [0xf472b6, 1.35], flair: 'petal',    metal: 0.36, rough: 0.28 },
  random:       { sky: 0x1c1c28, fog: 0.015, amb: [0xdddddd, 0.85], hemi: [0xffffff, 0x444458, 0.65], key: [0xffffff, 1.6],  fill: [0x38bdf8, 1.4],  rim: [0xf43f5e, 1.5],  flair: 'ring',     metal: 0.38, rough: 0.36 },
};

let THREE = null;
let threePromise = null;
let depthPct = 0;
let tiltLocked = false;
let activeTheme = 'default';

// Layer A: Full-viewport 3D World Backdrop (z-index: 2, behind UI)
let worldCanvas = null;
let worldRenderer = null;
let worldScene = null;
let worldCamera = null;
let worldGroup = null;
let worldAmbient = null;
let worldHemi = null;
let worldKey = null;
let worldFill = null;
let worldRim = null;
let worldSpot = null;
let worldAnimatedNodes = [];
let waveMesh = null;
let waveBasePos = null;

// Layer B: Full-viewport Transparent In-Track 3D Beat Overlay (z-index: 4, pointer-events: none, scissored below sticky bars!)
let beatCanvas = null;
let beatRenderer = null;
let beatScene = null;
let beatCamera = null;
let beatStageGroup = null;
let flairGroup = null;
let beatAmbient = null;
let beatHemi = null;
let beatKey = null;
let beatFill = null;
let beatRim = null;

let textureLoader = null;
const textureCache = new Map();

// Live DOM-synced 3D Beat Registry: key "t:b:beatIdx" -> { group, el, pulse, hoverAmt, pressAmt, isRest, accentColor, baseZ }
const beatRegistry = new Map();
const scannerPool = new Map(); // "t:b" -> { mesh, barEl, activeUntil }
let flairBursts = [];
let lastStructureSig = '';
let hoveredKey = null;
let pressedKey = null;

let rafId = null;
let lastFrameMs = 0;
let phaseSec = 0;
let smoothNx = 0.5;
let smoothNy = 0.34;
let targetNx = 0.5;
let targetNy = 0.34;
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
  try { return new THREE.Color(cssStr); } catch { return new THREE.Color(fallbackHex); }
}

function getThemeSkin(themeName = activeTheme) {
  return themeName === 'random'
    ? (document.body.dataset.randomFx || 'random')
    : (themeName || 'default');
}

function getLightingProfile(themeName = activeTheme) {
  const skin = getThemeSkin(themeName);
  return THEME_LIGHTING_PROFILES[skin] || THEME_LIGHTING_PROFILES.default;
}

function loadThemeTexture(themeName, tier = '', repeat = 5) {
  if (!THREE || !textureLoader) return null;
  const resolved = resolveTextureId(loadSurfacePref().texture, themeName);
  if (!resolved || resolved === 'none') return null;
  const url = textureUrl(resolved, tier);
  if (!url) return null;
  const key = `${url}@${repeat}`;
  if (textureCache.has(key)) return textureCache.get(key);

  const tex = textureLoader.load(url, () => wake(8), undefined, () => {});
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

function ensureRenderers() {
  if (worldRenderer && beatRenderer) return true;
  if (webglFailed || !THREE) return false;
  try {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const dpr = Math.min(1.5, Math.max(1, window.devicePixelRatio || 1));

    // 1. World Backdrop Canvas (z-index: 2, right before #background-oscilloscope)
    worldCanvas = document.getElementById('theme-3d-stage-canvas');
    if (!worldCanvas) {
      worldCanvas = document.createElement('canvas');
      worldCanvas.id = 'theme-3d-stage-canvas';
      worldCanvas.setAttribute('aria-hidden', 'true');
      const osc = document.getElementById('background-oscilloscope');
      if (osc && osc.parentNode) osc.before(worldCanvas);
      else document.body.prepend(worldCanvas);
    }

    worldRenderer = new THREE.WebGLRenderer({ canvas: worldCanvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    worldRenderer.setPixelRatio(dpr);
    worldRenderer.setSize(w, h, false);
    worldRenderer.shadowMap.enabled = true;
    worldRenderer.shadowMap.type = THREE.PCFSoftShadowMap;
    worldRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    worldRenderer.toneMappingExposure = 1.12;

    worldScene = new THREE.Scene();
    worldCamera = new THREE.PerspectiveCamera(48, w / h, 0.1, 220);
    worldCamera.position.set(0, 5.2, 14.5);
    worldCamera.lookAt(0, 0, -3);

    worldAmbient = new THREE.AmbientLight(0xffffff, 0.78);
    worldHemi = new THREE.HemisphereLight(0xffffff, 0x333344, 0.65);
    worldKey = new THREE.DirectionalLight(0xffffff, 1.6);
    worldKey.position.set(10, 16, 12);
    worldKey.castShadow = true;
    worldKey.shadow.mapSize.width = 512;
    worldKey.shadow.mapSize.height = 512;
    worldFill = new THREE.PointLight(0x66ccff, 1.6, 65);
    worldFill.position.set(-14, 7, 8);
    worldRim = new THREE.PointLight(0xff66cc, 1.7, 65);
    worldRim.position.set(14, 7, -10);
    worldSpot = new THREE.SpotLight(0xffffff, 1.8, 70, Math.PI / 4.2, 0.55, 1);
    worldSpot.position.set(0, 15, 6);
    worldScene.add(worldAmbient, worldHemi, worldKey, worldFill, worldRim, worldSpot, worldSpot.target);

    worldGroup = new THREE.Group();
    worldScene.add(worldGroup);

    // 2. Transparent In-Track 3D Beat Overlay Canvas (z-index: 4, pointer-events: none, aligned to every .beat-square!)
    beatCanvas = document.getElementById('theme-3d-beat-canvas');
    if (!beatCanvas) {
      beatCanvas = document.createElement('canvas');
      beatCanvas.id = 'theme-3d-beat-canvas';
      beatCanvas.setAttribute('aria-hidden', 'true');
      document.body.appendChild(beatCanvas);
    }

    beatRenderer = new THREE.WebGLRenderer({ canvas: beatCanvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    beatRenderer.setPixelRatio(dpr);
    beatRenderer.setSize(w, h, false);
    beatRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    beatRenderer.toneMappingExposure = 1.15;

    beatScene = new THREE.Scene();
    // Perspective camera where Z = 0 plane maps pixel-for-pixel to screen space!
    beatCamera = new THREE.PerspectiveCamera(36, w / h, 0.5, 4000);
    updateBeatCameraFrustum(w, h);

    beatAmbient = new THREE.AmbientLight(0xffffff, 0.85);
    beatHemi = new THREE.HemisphereLight(0xffffff, 0x333344, 0.72);
    beatKey = new THREE.DirectionalLight(0xffffff, 1.65);
    beatKey.position.set(220, 420, 680);
    beatFill = new THREE.PointLight(0x66ccff, 1.5, 2400);
    beatFill.position.set(-480, 180, 420);
    beatRim = new THREE.PointLight(0xff66cc, 1.7, 2400);
    beatRim.position.set(480, -180, 380);
    beatScene.add(beatAmbient, beatHemi, beatKey, beatFill, beatRim);

    beatStageGroup = new THREE.Group();
    flairGroup = new THREE.Group();
    beatScene.add(beatStageGroup, flairGroup);

    textureLoader = new THREE.TextureLoader();
    return true;
  } catch (err) {
    console.warn('Theme3DStage: WebGL setup failed.', err);
    webglFailed = true;
    return false;
  }
}

/** Position perspective beat camera so 1 world unit on Z = 0 equals exactly 1 CSS pixel! */
function updateBeatCameraFrustum(w, h) {
  if (!beatCamera) return;
  const fovRad = (beatCamera.fov * Math.PI) / 180;
  const dist = (h / 2) / Math.tan(fovRad / 2);
  beatCamera.aspect = Math.max(0.1, w / Math.max(1, h));
  beatCamera.position.set(0, 0, dist);
  beatCamera.lookAt(0, 0, 0);
  beatCamera.updateProjectionMatrix();
  beatCamera.userData.baseDist = dist;
}

/** Apply theme-specific lighting rigs to BOTH the 3D World and the In-Track 3D Beats */
function applyThemeLighting(themeName) {
  const prof = getLightingProfile(themeName);
  const p = readThemePalette();
  const cMain = makeColor(p.main, 0x00b430);
  const cAccent = makeColor(p.accent, 0xff9800);
  const isRand = themeName === 'random';

  if (worldAmbient && worldHemi && worldKey && worldFill && worldRim && worldSpot) {
    worldAmbient.color.setHex(prof.amb[0]); worldAmbient.intensity = prof.amb[1];
    worldHemi.color.setHex(prof.hemi[0]); worldHemi.groundColor.setHex(prof.hemi[1]); worldHemi.intensity = prof.hemi[2];
    worldKey.color.setHex(prof.key[0]); worldKey.intensity = prof.key[1];
    worldFill.color.copy(isRand ? cMain : new THREE.Color(prof.fill[0])); worldFill.intensity = prof.fill[1];
    worldRim.color.copy(isRand ? cAccent : new THREE.Color(prof.rim[0])); worldRim.intensity = prof.rim[1];
    worldSpot.color.copy(isRand ? cAccent : new THREE.Color(prof.rim[0])); worldSpot.intensity = prof.rim[1] * 0.85;
  }

  if (beatAmbient && beatHemi && beatKey && beatFill && beatRim) {
    beatAmbient.color.setHex(prof.amb[0]); beatAmbient.intensity = Math.max(0.82, prof.amb[1]);
    beatHemi.color.setHex(prof.hemi[0]); beatHemi.groundColor.setHex(prof.hemi[1]); beatHemi.intensity = prof.hemi[2];
    beatKey.color.setHex(prof.key[0]); beatKey.intensity = prof.key[1];
    beatFill.color.copy(isRand ? cMain : new THREE.Color(prof.fill[0])); beatFill.intensity = prof.fill[1] * 0.85;
    beatRim.color.copy(isRand ? cAccent : new THREE.Color(prof.rim[0])); beatRim.intensity = prof.rim[1] * 0.9;
  }
}

/** Build dramatic peripheral 3D theme world + bespoke animated flair for all 18 themes */
function buildThemeWorld(themeName) {
  if (!THREE || !worldGroup || !worldScene) return;
  disposeGroup(worldGroup);
  worldAnimatedNodes = [];
  waveMesh = null;
  waveBasePos = null;

  applyThemeLighting(themeName);

  const prof = getLightingProfile(themeName);
  const p = readThemePalette();
  const cBg = makeColor(p.bg, 0x161622);
  const cMain = makeColor(p.main, 0x00b430);
  const cAccent = makeColor(p.accent, 0xff9800);
  const cHigh = makeColor(p.highlight, 0x90e0a0);
  const cAlt1 = makeColor(p.alt1, 0x4682b4);
  const skin = getThemeSkin(themeName);
  const isDark = ['dark', 'hiVis', 'synthwave', 'evangelion01', 'spiderMan'].includes(skin)
    || document.body.classList.contains('is-dark');

  worldScene.fog = new THREE.FogExp2(new THREE.Color(prof.sky), prof.fog);

  const floorTex = loadThemeTexture(themeName, '', 8);
  const cardTex = loadThemeTexture(themeName, 'card', 3);

  const addFloor = (color, roughness = prof.rough, metalness = prof.metal) => {
    const geo = new THREE.PlaneGeometry(100, 100, 1, 1);
    const mat = new THREE.MeshStandardMaterial({
      color,
      map: floorTex || null,
      bumpMap: floorTex || null,
      bumpScale: 0.18,
      roughness,
      metalness,
      transparent: true,
      opacity: 0.94,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = -4.3;
    mesh.receiveShadow = true;
    worldGroup.add(mesh);
    return mesh;
  };

  // Theme-specific floating atmospheric particles (drifting ash, sakura petals, sprinkles, stars, sparks!)
  const pCount = skin === 'dark' ? 420 : 140;
  const pArr = new Float32Array(pCount * 3);
  for (let i = 0; i < pCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    pArr[i * 3] = skin === 'dark' ? (Math.random() - 0.5) * 60 : side * (6 + Math.random() * 14);
    pArr[i * 3 + 1] = -3 + Math.random() * 18;
    pArr[i * 3 + 2] = 6 - Math.random() * 38;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pArr, 3));
  const pColor = new THREE.Color(prof.rim[0]);
  const pts = new THREE.Points(pGeo, new THREE.PointsMaterial({ color: pColor, size: skin === 'dark' ? 0.24 : 0.2, transparent: true, opacity: 0.78 }));
  worldGroup.add(pts);
  worldAnimatedNodes.push({ node: pts, type: 'spinY', speed: 0.025, audioGain: 0.08 });

  if (skin === 'synthwave') {
    addFloor(new THREE.Color(0x0d0424), 0.45, 0.5);
    const grid = new THREE.GridHelper(84, 42, 0x00f5ff, 0xff2ad4);
    grid.position.y = -4.25;
    worldGroup.add(grid);

    // Segmented Outrun Horizon Sun + sweeping volumetric laser searchlights!
    const sun = new THREE.Mesh(
      new THREE.CircleGeometry(7.6, 44),
      new THREE.MeshBasicMaterial({ color: 0xff3da6, transparent: true, opacity: 0.84 })
    );
    sun.position.set(0, 4.6, -24);
    worldGroup.add(sun);
    worldAnimatedNodes.push({ node: sun, type: 'pulseScale', baseScale: 1, audioGain: 0.16 });

    for (const side of [-1, 1]) {
      const beam = new THREE.Mesh(
        new THREE.ConeGeometry(2.2, 26, 16, 1, true),
        new THREE.MeshBasicMaterial({ color: side < 0 ? 0x00f5ff : 0xff2ad4, transparent: true, opacity: 0.12, side: THREE.DoubleSide })
      );
      beam.position.set(side * 12, 4, -14);
      beam.rotation.z = side * 0.45;
      worldGroup.add(beam);
      worldAnimatedNodes.push({ node: beam, type: 'swayZ', baseRot: side * 0.45, amp: 0.22, speed: 0.7, audioGain: 0.35 });

      for (let i = 0; i < 4; i++) {
        const peak = new THREE.Mesh(
          new THREE.ConeGeometry(5.6, 9 + i * 1.4, 5),
          new THREE.MeshStandardMaterial({ color: 0x1b0742, emissive: side < 0 ? 0x00d8ff : 0xff00d4, emissiveIntensity: 0.48, wireframe: true })
        );
        peak.position.set(side * (10 + i * 2.8), 0.2, 1 - i * 6.8);
        peak.rotation.y = i * 0.6;
        worldGroup.add(peak);
        worldAnimatedNodes.push({ node: peak, type: 'audioLift', baseY: peak.position.y, audioGain: 0.9 });
      }
    }
  } else if (skin === 'evangelion01') {
    addFloor(new THREE.Color(0x161224), 0.5, 0.6);
    const grid = new THREE.GridHelper(80, 40, 0xff8a1e, 0x3a2662);
    grid.position.y = -4.25;
    worldGroup.add(grid);
    const hexMat = new THREE.MeshStandardMaterial({ color: 0xff8a1e, emissive: 0xff6a00, emissiveIntensity: 0.8, wireframe: true });
    for (let i = 0; i < 4; i++) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(5 + i * 2.4, 5.4 + i * 2.4, 8), hexMat);
      ring.position.set(0, 1.4, -10 - i * 3);
      ring.rotation.z = (i * Math.PI) / 8;
      worldGroup.add(ring);
      worldAnimatedNodes.push({ node: ring, type: 'spinZ', speed: (i % 2 === 0 ? 1 : -1) * (0.15 + i * 0.04), audioGain: 0.42 });
    }
    const pylonMat = new THREE.MeshStandardMaterial({ color: 0x2c3240, map: cardTex || null, bumpMap: cardTex || null, bumpScale: 0.16, roughness: 0.4, metalness: 0.78 });
    const greenStrip = new THREE.MeshBasicMaterial({ color: 0x8dff2a });
    const amberStrip = new THREE.MeshBasicMaterial({ color: 0xff8a1e });
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(1.6, 14, 2.0), pylonMat);
        pylon.position.set(side * (11.5 + i * 2.0), 2.2, 0 - i * 5.8);
        pylon.castShadow = true;
        worldGroup.add(pylon);
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 13.2, 2.06), i % 2 === 0 ? greenStrip : amberStrip);
        strip.position.set(pylon.position.x - side * 0.78, 2.2, pylon.position.z);
        worldGroup.add(strip);
      }
    }
  } else if (skin === 'spiderMan') {
    addFloor(new THREE.Color(0x091630), 0.25, 0.75);
    const towerMat = new THREE.MeshStandardMaterial({ color: 0x143570, map: floorTex || null, bumpMap: floorTex || null, bumpScale: 0.18, roughness: 0.18, metalness: 0.8, emissive: 0x0b1c3e, emissiveIntensity: 0.42 });
    const litMat = new THREE.MeshBasicMaterial({ color: 0xffe099, transparent: true, opacity: 0.84 });
    const towers = [[-11, 0, 3.8, 22, 3.8], [11, 0, 3.8, 24, 3.8], [-13, -9, 4.4, 26, 4.4], [13, -9, 4.4, 25, 4.4], [-9, -19, 5.2, 30, 5.2], [9, -19, 5.2, 29, 5.2]];
    for (const [x, z, w, h, d] of towers) {
      const bldg = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), towerMat);
      bldg.position.set(x, h / 2 - 4.4, z);
      worldGroup.add(bldg);
      for (let wy = 0; wy < 6; wy++) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.34, d + 0.08), litMat);
        band.position.set(x, -1.2 + wy * 2.8, z);
        worldGroup.add(band);
      }
    }
    const webMat = new THREE.LineBasicMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0.65 });
    for (let i = 0; i < 8; i++) {
      const y = -2.2 + i * 1.35;
      const z = 3.5 - i * 2.4;
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-11.5, y + 1.5, z), new THREE.Vector3(0, y - 0.9, z + 1.1), new THREE.Vector3(11.5, y + 1.2, z));
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(22)), webMat);
      worldGroup.add(line);
    }
  } else if (skin === 'beach') {
    const waveGeo = new THREE.PlaneGeometry(80, 58, 38, 28);
    waveGeo.rotateX(-Math.PI / 2);
    waveBasePos = new Float32Array(waveGeo.attributes.position.array);
    waveMesh = new THREE.Mesh(waveGeo, new THREE.MeshStandardMaterial({ color: 0x0d98be, roughness: 0.16, metalness: 0.38, flatShading: true }));
    waveMesh.position.set(0, -3.9, -2);
    worldGroup.add(waveMesh);
    const sun = new THREE.Mesh(new THREE.SphereGeometry(4.2, 24, 24), new THREE.MeshBasicMaterial({ color: 0xffcc6e }));
    sun.position.set(9.5, 7.2, -24);
    worldGroup.add(sun);
  } else if (skin === 'iceCream') {
    addFloor(new THREE.Color(0xe9c492), 0.85, 0.05);
    const grid = new THREE.GridHelper(72, 36, 0xb87b3e, 0xd49d60);
    grid.position.y = -4.25;
    worldGroup.add(grid);
    const scoopColors = [0xffa6c9, 0x9ef0d4, 0xfff0a8, 0xd7b3ff];
    for (let i = 0; i < 8; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const scoop = new THREE.Mesh(new THREE.SphereGeometry(1.5 + (i % 2) * 0.4, 20, 20), new THREE.MeshStandardMaterial({ color: scoopColors[i % scoopColors.length], roughness: 0.6 }));
      scoop.position.set(side * (9 + (i % 3) * 2.4), -0.4 + (i % 3) * 1.8, 1 - Math.floor(i / 2) * 4.5);
      worldGroup.add(scoop);
      worldAnimatedNodes.push({ node: scoop, type: 'audioLift', baseY: scoop.position.y, audioGain: 0.5 });
    }
    // Floating 3D rainbow candy sprinkles!
    const spColors = [0xff4d94, 0x38d9a9, 0xffd43b, 0x748ffc];
    for (let i = 0; i < 18; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const sp = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.45, 4, 8), new THREE.MeshStandardMaterial({ color: spColors[i % spColors.length], roughness: 0.35 }));
      sp.position.set(side * (7.5 + (i % 4) * 1.9), -1.8 + (i % 5) * 1.5, 4 - i * 0.8);
      sp.rotation.set(i * 0.6, i * 0.9, i * 0.4);
      worldGroup.add(sp);
      worldAnimatedNodes.push({ node: sp, type: 'spinY', speed: side * 0.45, audioGain: 0.3 });
    }
  } else if (skin === 'helloKitty') {
    addFloor(new THREE.Color(0xffd7e6), 0.85, 0.05);
    const knotMat = new THREE.MeshStandardMaterial({ color: 0xff4d88, roughness: 0.25, metalness: 0.14 });
    const pearlMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.14, metalness: 0.3 });
    for (const side of [-1, 1]) {
      const bow = new THREE.Mesh(new THREE.TorusKnotGeometry(2.0, 0.45, 48, 10, 2, 3), knotMat);
      bow.position.set(side * 9.5, 2.2, -5);
      worldGroup.add(bow);
      worldAnimatedNodes.push({ node: bow, type: 'spinY', speed: side * 0.24, audioGain: 0.28 });
    }
    for (let i = 0; i < 12; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 16), pearlMat);
      pearl.position.set(side * (8 + (i % 3) * 2.2), -1 + (i % 4) * 1.8, 3 - i * 1.6);
      worldGroup.add(pearl);
      worldAnimatedNodes.push({ node: pearl, type: 'audioLift', baseY: pearl.position.y, audioGain: 0.55 });
    }
  } else if (skin === 'dark') {
    addFloor(new THREE.Color(0x080d1a), 0.65, 0.35);
    for (let i = 0; i < 3; i++) {
      const arm = new THREE.Mesh(
        new THREE.TorusGeometry(6.8 + i * 2.2, 0.08, 10, 64),
        new THREE.MeshStandardMaterial({ color: i === 1 ? 0xfde047 : 0x88cfff, emissive: 0x3b82f6, emissiveIntensity: 0.48 })
      );
      arm.position.set(0, 1.8, -12);
      arm.rotation.set(0.4 + i * 0.5, i * 0.7, 0);
      worldGroup.add(arm);
      worldAnimatedNodes.push({ node: arm, type: 'spinY', speed: (i % 2 ? -1 : 1) * 0.12, audioGain: 0.25 });
    }
  } else {
    addFloor(cBg.clone().lerp(cHigh, isDark ? 0.14 : 0.22), prof.rough, prof.metal);
    const grid = new THREE.GridHelper(68, 34, cMain, cAlt1);
    grid.position.y = -4.25;
    grid.material.transparent = true;
    grid.material.opacity = isDark ? 0.42 : 0.24;
    worldGroup.add(grid);

    const matA = new THREE.MeshStandardMaterial({ color: cMain, map: cardTex || null, bumpMap: cardTex || null, bumpScale: 0.16, roughness: prof.rough, metalness: prof.metal });
    const matB = new THREE.MeshStandardMaterial({ color: cAccent, roughness: prof.rough * 0.85, metalness: prof.metal });
    const geos = skin === 'comicBook' || skin === 'manga'
      ? [new THREE.BoxGeometry(2.2, 7.2, 2.2), new THREE.BoxGeometry(1.7, 5, 1.7)]
      : skin === 'arizonaTea'
        ? [new THREE.OctahedronGeometry(1.2), new THREE.TorusGeometry(1.2, 0.22, 10, 24)]
        : [new THREE.IcosahedronGeometry(1.5, 0), new THREE.CylinderGeometry(0.95, 1.15, 7.5, 8)];

    for (let i = 0; i < 8; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const rank = Math.floor(i / 2);
      const geo = geos[i % geos.length].clone();
      const mesh = new THREE.Mesh(geo, i % 2 === 0 ? matA : matB);
      mesh.position.set(side * (9.5 + rank * 2.2), 0.6 + (rank % 2) * 1.4, 2 - rank * 5.2);
      worldGroup.add(mesh);
      if (skin === 'comicBook' || skin === 'manga') {
        mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0x111115 })));
      }
      worldAnimatedNodes.push({ node: mesh, type: i % 2 === 0 ? 'spinY' : 'audioLift', baseY: mesh.position.y, speed: side * 0.16, audioGain: 0.55 });
    }
  }
}

/** Build theme-authentic 3D unit-scaled sculpture for an individual IN-TRACK beat square */
function createInTrackBeatMesh(skin, prof, baseColor, accentColor, isRest, isAccent, isMain, sliceCount, btnTex) {
  const group = new THREE.Group();

  if (sliceCount > 1 && !isRest) {
    // Multi-blade 3D sliced sub-pillars right inside the beat square!
    const blades = Math.min(6, sliceCount);
    const gap = 0.055;
    const bw = Math.max(0.08, (1 - gap * (blades - 1)) / blades);
    const mat = new THREE.MeshStandardMaterial({
      color: accentColor,
      map: btnTex || null,
      emissive: accentColor,
      emissiveIntensity: 0.34,
      roughness: prof.rough,
      metalness: prof.metal,
    });
    for (let s = 0; s < blades; s++) {
      const x = -0.5 + bw / 2 + s * (bw + gap);
      const zScale = 0.85 + (s % 2) * 0.3;
      const m = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.9, zScale), mat.clone());
      m.position.set(x, 0, zScale / 2);
      group.add(m);
    }
    return group;
  }

  if (skin === 'iceCream' && !isRest) {
    // True 3-layer 3D Ice Cream Sandwich stacked vertically (Y) so chocolate wafers + thick pastel cream shine in 3D!
    const waferMat = new THREE.MeshStandardMaterial({ color: 0x522c18, map: btnTex || null, roughness: 0.76 });
    const creamMat = new THREE.MeshStandardMaterial({ color: baseColor, emissive: baseColor, emissiveIntensity: 0.18, roughness: 0.45 });
    const botWafer = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.24, 0.94), waferMat);
    botWafer.position.set(0, -0.34, 0.47);
    const cream = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.44, 0.9), creamMat);
    cream.position.set(0, 0, 0.47);
    const topWafer = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.24, 0.94), waferMat.clone());
    topWafer.position.set(0, 0.34, 0.47);
    group.add(botWafer, cream, topWafer);
    return group;
  }

  let geo;
  if (skin === 'helloKitty') {
    // Rounded glossy cushion cylinder facing the viewer
    geo = new THREE.CylinderGeometry(0.46, 0.48, 0.92, 20);
    geo.rotateX(Math.PI / 2);
  } else if (skin === 'evangelion01') {
    // Chamfered NERV hexagonal armor piston
    geo = new THREE.CylinderGeometry(0.46, 0.5, 0.95, 6);
    geo.rotateX(Math.PI / 2);
  } else if (skin === 'colorblind' && !isRest) {
    // Shape-redundant 3D beat geometry for colorblind accessibility!
    geo = isAccent ? new THREE.OctahedronGeometry(0.54)
      : isMain ? new THREE.BoxGeometry(0.92, 0.88, 0.95)
      : new THREE.CylinderGeometry(0.4, 0.44, 0.75, 8);
    if (!isAccent && !isMain) geo.rotateX(Math.PI / 2);
  } else {
    geo = new THREE.BoxGeometry(0.94, 0.9, 0.95);
  }

  const mat = new THREE.MeshStandardMaterial({
    color: baseColor,
    map: btnTex || null,
    bumpMap: btnTex || null,
    bumpScale: 0.12,
    emissive: isRest ? new THREE.Color(0x000000) : baseColor,
    emissiveIntensity: isRest ? 0.02 : isAccent ? 0.36 : 0.16,
    roughness: prof.rough,
    metalness: prof.metal,
    transparent: isRest,
    opacity: isRest ? 0.38 : 0.98,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.z = 0.48;
  group.add(mesh);

  // Crisp glowing/inked bevel wireframe edges for architectural clarity
  if (skin === 'synthwave' || skin === 'comicBook' || skin === 'manga' || skin === 'evangelion01' || skin === 'hiVis' || isAccent) {
    const edgeColor = (skin === 'comicBook' || skin === 'manga') ? 0x111115 : accentColor;
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo),
      new THREE.LineBasicMaterial({ color: edgeColor, transparent: true, opacity: isRest ? 0.3 : 0.88 })
    );
    mesh.add(edges);
  }

  return group;
}

function computeStructureSignature(tracks) {
  return `${activeTheme}|` + tracks.map((t) => (
    `${t.muted ? 1 : 0}${t.solo ? 1 : 0}:` + (t.barSettings || []).map((b) => (
      `${b.beats}x${b.subdivision}|r${(b.rests || []).join(',')}|v${JSON.stringify(b.velocities || {})}|s${JSON.stringify(b.beatSlices || {})}`
    )).join(';')
  )).join('||');
}

/** Rebuild ALL in-track 3D beat sculptures across EVERY track & EVERY bar! */
export function sync3DBeatBlocks(force = false) {
  if (!THREE || !beatStageGroup) return;
  const tracks = AppState.getTracks?.() || [];
  const sig = computeStructureSignature(tracks);
  if (!force && sig === lastStructureSig) return;
  lastStructureSig = sig;

  disposeGroup(beatStageGroup);
  beatRegistry.clear();
  scannerPool.clear();

  const prof = getLightingProfile(activeTheme);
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
  const btnTex = loadThemeTexture(activeTheme, 'btn', 1);
  const skin = getThemeSkin(activeTheme);
  const anySolo = tracks.some((t) => t.solo);

  for (let tIdx = 0; tIdx < tracks.length; tIdx++) {
    const track = tracks[tIdx];
    const bars = track.barSettings || [];
    const effMuted = Boolean(track.muted) || (anySolo && !track.solo);
    const trackColor = paletteCycle[tIdx % paletteCycle.length];

    for (let bIdx = 0; bIdx < bars.length; bIdx++) {
      const bar = bars[bIdx];
      const barEl = document.querySelector(`.bar-visual[data-container-index="${tIdx}"][data-bar-index="${bIdx}"]`);
      if (!barEl) continue;

      // Per-bar glowing 3D playhead laser scanner bar
      const scanMesh = new THREE.Mesh(
        new THREE.BoxGeometry(5, 1, 1),
        new THREE.MeshBasicMaterial({ color: cAccent, transparent: true, opacity: 0.85 })
      );
      scanMesh.visible = false;
      beatStageGroup.add(scanMesh);
      scannerPool.set(`${tIdx}:${bIdx}`, { mesh: scanMesh, barEl, beatKey: null });

      const slots = getVisualBeatSlots(bar);
      const rests = new Set(bar.rests || []);
      const velocities = bar.velocities || {};
      const slices = bar.beatSlices || {};

      for (const slot of slots) {
        const beatIdx = slot.index;
        const beatEl = barEl.querySelector(`.beat-square[data-beat-index="${beatIdx}"]`);
        if (!beatEl) continue;

        const isRest = rests.has(beatIdx);
        const vel = velocities[beatIdx] ?? (slot.mainBeat ? 0.9 : 0.65);
        const isAccent = !isRest && vel >= 0.95;
        const sliceCount = Number(slices[beatIdx]) || 1;

        const baseColor = effMuted
          ? new THREE.Color(0x525868)
          : isRest
            ? cBg.clone().lerp(new THREE.Color(0x666678), 0.52)
            : isAccent
              ? cAccent
              : slot.mainBeat
                ? trackColor
                : trackColor.clone().lerp(cHigh, 0.44);

        const group = createInTrackBeatMesh(
          skin, prof, baseColor, cAccent, isRest, isAccent, Boolean(slot.mainBeat), sliceCount, btnTex
        );
        group.visible = false;
        beatStageGroup.add(group);

        const key = `${tIdx}:${bIdx}:${beatIdx}`;
        beatRegistry.set(key, {
          key,
          trackIndex: tIdx,
          barIndex: bIdx,
          beatIndex: beatIdx,
          group,
          el: beatEl,
          pulse: 0,
          hoverAmt: 0,
          pressAmt: 0,
          isRest,
          isAccent,
          accentColor: isAccent ? cAccent : trackColor,
        });
      }
    }
  }
  wake(24);
}

function schedule3DSequencerSync(force = false) {
  if (depthPct <= 0 || !beatRenderer) return;
  if (force) lastStructureSig = '';
  if (syncQueued) return;
  syncQueued = true;
  requestAnimationFrame(() => {
    syncQueued = false;
    sync3DBeatBlocks(force);
  });
}

/** Spawn a theme-specific 3D flair burst right off the active in-track beat square! */
function spawnThemeBeatFlair(x, y, z, color) {
  if (!THREE || !flairGroup) return;
  if (flairBursts.length >= 16) {
    const oldest = flairBursts.shift();
    flairGroup.remove(oldest.mesh);
    oldest.mesh.traverse?.((n) => { n.geometry?.dispose?.(); n.material?.dispose?.(); });
  }

  const prof = getLightingProfile(activeTheme);
  let mesh;

  if (prof.flair === 'atfield') {
    // Robot: glowing octagonal AT-Field energy burst!
    mesh = new THREE.Mesh(
      new THREE.RingGeometry(12, 16, 8),
      new THREE.MeshBasicMaterial({ color: 0xff8a1e, side: THREE.DoubleSide, transparent: true, opacity: 0.92 })
    );
  } else if (prof.flair === 'laser' || prof.flair === 'slash') {
    // Synthwave / Manga: sharp glowing X-cross / katana flare!
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: prof.flair === 'slash' ? 0xdc143c : 0x00f5ff, transparent: true, opacity: 0.92 });
    const a = new THREE.Mesh(new THREE.BoxGeometry(38, 3, 2), mat);
    a.rotation.z = 0.55;
    const b = new THREE.Mesh(new THREE.BoxGeometry(38, 3, 2), mat.clone());
    b.rotation.z = -0.55;
    g.add(a, b);
    mesh = g;
  } else if (prof.flair === 'sparkle' || prof.flair === 'star' || prof.flair === 'gold' || prof.flair === 'burst') {
    // Hello Kitty / Dark / Tuxedo / Comic: 4-point faceted star flare!
    mesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(12, 0),
      new THREE.MeshBasicMaterial({ color, wireframe: prof.flair === 'burst', transparent: true, opacity: 0.9 })
    );
  } else if (prof.flair === 'silk') {
    // Spider: radial 6-spoke silk glint!
    mesh = new THREE.Mesh(
      new THREE.RingGeometry(10, 14, 6),
      new THREE.MeshBasicMaterial({ color: 0xeaf6ff, wireframe: true, transparent: true, opacity: 0.92 })
    );
  } else {
    // Beach / Pistachio / Ice Cream / Gundam / default: crisp expanding 3D halo ring
    mesh = new THREE.Mesh(
      new THREE.RingGeometry(12, 17, 28),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.88 })
    );
  }

  mesh.position.set(x, y, z + 10);
  flairGroup.add(mesh);
  flairBursts.push({ mesh, life: 1, flair: prof.flair });
}

function trigger3DBeatPulse(trackIndex, barIndex, beatIndex) {
  if (depthPct <= 0 || isSuppressed()) return;
  const key = `${trackIndex}:${barIndex}:${beatIndex}`;
  const entry = beatRegistry.get(key);
  const scanner = scannerPool.get(`${trackIndex}:${barIndex}`);
  if (scanner) {
    scanner.beatKey = key;
    scanner.mesh.visible = true;
  }
  if (entry && !entry.isRest) {
    entry.pulse = 1;
    if (entry.group.visible) {
      spawnThemeBeatFlair(entry.group.position.x, entry.group.position.y, entry.group.position.z + 24, entry.accentColor);
    }
  }
  wake(42);
}

function clear3DPlayheads() {
  for (const sc of scannerPool.values()) {
    sc.mesh.visible = false;
    sc.beatKey = null;
  }
  wake(12);
}

/** Compute the safe vertical scissor boundary strictly below active sticky top bars! */
function getStickyClipTopPx() {
  let clipTop = 0;
  const stickyIds = ['sticky-mobile-controls', 'sticky-edit-filter-bar', 'mt-workspace-bar'];
  for (const id of stickyIds) {
    const el = document.getElementById(id);
    if (!el || el.hidden) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    if (cs.position === 'fixed' || cs.position === 'sticky') {
      const r = el.getBoundingClientRect();
      if (r.height > 0 && r.top >= -4 && r.bottom < window.innerHeight * 0.45) {
        clipTop = Math.max(clipTop, Math.ceil(r.bottom));
      }
    }
  }
  return clipTop;
}

function applyDepthCSS() {
  const norm = isSuppressed() ? 0 : depthPct / 100;
  const root = document.documentElement;
  root.style.setProperty('--theme-3d-depth', norm.toFixed(3));
  root.style.setProperty('--theme-3d-tilt-lock', tiltLocked ? '0' : '1');
  document.body?.classList.toggle('theme-3d-active', norm > 0);
  document.body?.classList.toggle('theme-3d-beats-gl', norm > 0 && !webglFailed);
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

  const show = norm > 0 && !webglFailed;
  if (worldCanvas) {
    worldCanvas.style.display = show ? 'block' : 'none';
    worldCanvas.style.opacity = show ? String(Math.min(1, 0.35 + norm * 0.65)) : '0';
  }
  if (beatCanvas) {
    beatCanvas.style.display = show ? 'block' : 'none';
    beatCanvas.style.opacity = show ? String(Math.min(1, 0.25 + norm * 0.75)) : '0';
  }
}

function updateUnifiedLightCSS(norm) {
  const root = document.documentElement;
  const tiltMul = tiltLocked ? 0 : 1;
  const cardRx = ((4.2 * norm) + (0.5 - smoothNy) * 10 * norm) * tiltMul;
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

  const motionScale = audio.isPlaying ? (1 + realEnergy * 1.4) : 0.24;
  phaseSec += dt * motionScale;

  // --- 1. Render Full-Viewport 3D Theme World Backdrop ---
  if (worldRenderer && worldScene && worldCamera) {
    const camOffX = tiltLocked ? 0 : (smoothNx - 0.5) * 4.6 * norm;
    const camOffY = tiltLocked ? 0 : (0.5 - smoothNy) * 2.5 * norm;
    worldCamera.fov = 40 + norm * 16;
    worldCamera.updateProjectionMatrix();
    worldCamera.position.set(camOffX, 9.2 - norm * 4.8 + camOffY, 16.0 - norm * 3.6);
    worldCamera.lookAt(0, -1.1 + norm * 0.9, -2.5);

    if (worldKey) worldKey.position.set((smoothNx - 0.5) * 26, 15 + (0.5 - smoothNy) * 6, 12);
    if (worldSpot) {
      worldSpot.target.position.set((smoothNx - 0.5) * 14, -2, -4);
      worldSpot.intensity = (1.5 + realEnergy * 2.2) * (0.55 + norm * 0.45);
    }

    for (const item of worldAnimatedNodes) {
      if (item.type === 'spinZ') item.node.rotation.z += dt * item.speed * (0.4 + realEnergy * item.audioGain * 4.2);
      else if (item.type === 'spinY') item.node.rotation.y += dt * item.speed * (0.4 + realEnergy * item.audioGain * 4.2);
      else if (item.type === 'audioLift') item.node.position.y = item.baseY + realLow * item.audioGain * norm * 2.1;
      else if (item.type === 'pulseScale') { const s = item.baseScale + realLow * item.audioGain * norm; item.node.scale.set(s, s, 1); }
      else if (item.type === 'swayZ') item.node.rotation.z = item.baseRot + Math.sin(phaseSec * item.speed) * item.amp * (1 + realLow * item.audioGain);
    }

    if (waveMesh && waveBasePos) {
      const pos = waveMesh.geometry.attributes.position;
      const amp = (0.24 + realLow * 1.05) * norm;
      for (let i = 0; i < pos.count; i++) {
        const bx = waveBasePos[i * 3];
        const bz = waveBasePos[i * 3 + 2];
        pos.setY(i, Math.sin(bx * 0.35 + phaseSec * 1.6) * Math.cos(bz * 0.3 + phaseSec * 1.1) * amp);
      }
      pos.needsUpdate = true;
      waveMesh.geometry.computeVertexNormals();
    }

    worldRenderer.render(worldScene, worldCamera);
  }

  // --- 2. Render In-Track DOM-Synced 3D Beat Sculptures & Per-Theme Flair ---
  let anyBeatMoving = false;
  let anyFlair = false;

  if (beatRenderer && beatScene && beatCamera) {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const baseDist = beatCamera.userData.baseDist || (h / 2) / Math.tan((beatCamera.fov * Math.PI) / 360);

    // Subtle synchronized camera parallax so you see the extruded 3D side-walls of EVERY beat inside every track!
    const tiltMul = tiltLocked ? 0 : 1;
    const camShiftX = (smoothNx - 0.5) * 145 * norm * tiltMul;
    const camShiftY = (0.5 - smoothNy) * 115 * norm * tiltMul;
    beatCamera.position.set(camShiftX, camShiftY, baseDist);
    beatCamera.lookAt(0, 0, 0);

    if (beatKey) beatKey.position.set((smoothNx - 0.5) * 850, 320 + (0.5 - smoothNy) * 350, 680);
    if (beatRim) beatRim.intensity = (1.3 + realEnergy * 1.8) * (0.55 + norm * 0.45);

    const extrudeBaseZ = 10 + norm * 28;
    const baseTiltX = (0.12 + (0.5 - smoothNy) * 0.22) * norm * tiltMul;
    const baseTiltY = ((smoothNx - 0.5) * 0.26) * norm * tiltMul;

    // Position every 3D beat sculpture pixel-for-pixel inside its exact .beat-square DOM rect!
    for (const st of beatRegistry.values()) {
      const el = st.el;
      if (!el?.isConnected) {
        st.group.visible = false;
        continue;
      }
      const r = el.getBoundingClientRect();
      if (r.width < 3 || r.height < 3 || r.bottom < 0 || r.top > h || r.right < 0 || r.left > w) {
        st.group.visible = false;
        continue;
      }

      // Smooth beat launch spring + hover/press mechanical physics
      if (st.pulse > 0.004) {
        st.pulse *= Math.pow(0.032, dt);
        anyBeatMoving = true;
      } else if (st.pulse !== 0) {
        st.pulse = 0;
      }

      const hoverTarget = hoveredKey === st.key ? 1 : 0;
      const pressTarget = pressedKey === st.key ? 1 : 0;
      if (Math.abs(hoverTarget - st.hoverAmt) > 0.01) {
        st.hoverAmt += (hoverTarget - st.hoverAmt) * Math.min(1, dt * 14);
        anyBeatMoving = true;
      } else st.hoverAmt = hoverTarget;
      if (Math.abs(pressTarget - st.pressAmt) > 0.01) {
        st.pressAmt += (pressTarget - st.pressAmt) * Math.min(1, dt * 20);
        anyBeatMoving = true;
      } else st.pressAmt = pressTarget;

      const cx = (r.left + r.width / 2) - w / 2;
      const cy = h / 2 - (r.top + r.height / 2);
      const restMul = st.isRest ? 0.24 : st.isAccent ? 1.28 : 1.0;
      const depthZ = Math.max(4, extrudeBaseZ * restMul * (1 - st.pressAmt * 0.55) + st.hoverAmt * 8 * norm + st.pulse * (28 + norm * 34));
      const popZ = (st.isRest ? -4 : st.isAccent ? 6 : 0) * norm + st.hoverAmt * 7 * norm - st.pressAmt * 9 * norm + st.pulse * (22 + norm * 28);

      st.group.visible = true;
      st.group.position.set(cx, cy, popZ);
      st.group.scale.set(
        r.width * (1 + st.pulse * 0.08 - st.pressAmt * 0.04),
        r.height * (1 + st.pulse * 0.1 - st.pressAmt * 0.04),
        depthZ
      );
      st.group.rotation.set(
        baseTiltX - st.pulse * 0.22 * norm,
        baseTiltY + st.pulse * 0.14 * norm,
        0
      );

      st.group.traverse((child) => {
        if (child.isMesh && child.material && !st.isRest && child.material.emissiveIntensity !== undefined) {
          child.material.emissiveIntensity = (st.isAccent ? 0.34 : 0.16) + st.hoverAmt * 0.22 + st.pulse * 1.35 + realEnergy * 0.18;
        }
      });
    }

    // Align per-bar 3D playhead scanners
    for (const sc of scannerPool.values()) {
      if (!sc.mesh.visible || !sc.beatKey) continue;
      const beatSt = beatRegistry.get(sc.beatKey);
      if (!beatSt || !beatSt.group.visible) { sc.mesh.visible = false; continue; }
      sc.mesh.position.set(beatSt.group.position.x, beatSt.group.position.y, 18 * norm + 14);
      sc.mesh.scale.set(1, beatSt.group.scale.y * 1.25, 22 * norm + 12);
    }

    // Animate theme-specific 3D flair bursts
    for (let i = flairBursts.length - 1; i >= 0; i--) {
      const fb = flairBursts[i];
      fb.life -= dt * 2.4;
      if (fb.life <= 0) {
        flairGroup.remove(fb.mesh);
        fb.mesh.traverse?.((n) => { n.geometry?.dispose?.(); n.material?.dispose?.(); });
        flairBursts.splice(i, 1);
      } else {
        anyFlair = true;
        const t = 1 - fb.life;
        const s = 0.8 + t * (2.6 + norm * 1.8);
        fb.mesh.scale.set(s, s, s);
        fb.mesh.rotation.z += dt * (fb.flair === 'atfield' ? 2.2 : 3.4);
        fb.mesh.position.z += dt * 75;
        fb.mesh.traverse?.((n) => {
          if (n.material && n.material.opacity !== undefined) n.material.opacity = fb.life * 0.9;
        });
      }
    }

    // Scissor-clip the 3D beat overlay strictly below sticky top bars so beats NEVER bleed over toolbars!
    const clipTop = getStickyClipTopPx();
    const openModal = Boolean(
      document.querySelector('.modal[style*="display: flex"], .modal[style*="display: block"], #theme-menu:not([hidden]), .subdivision-options-container.visible')
    );
    if (openModal) {
      beatRenderer.setScissorTest(false);
      beatRenderer.clear();
    } else {
      const visH = Math.max(0, h - clipTop);
      beatRenderer.setScissorTest(true);
      beatRenderer.setScissor(0, 0, w, visH);
      beatRenderer.render(beatScene, beatCamera);
      beatRenderer.setScissorTest(false);
    }
  }

  const settling = Math.abs(targetNx - smoothNx) > 0.003 || Math.abs(targetNy - smoothNy) > 0.003;
  if (dirtyFrames > 0) dirtyFrames--;
  if (audio.isPlaying || anyBeatMoving || anyFlair || settling || dirtyFrames > 0 || (waveMesh && norm > 0)) {
    rafId = requestAnimationFrame(renderLoop);
  }
}

function resolveBeatKeyFromTarget(target) {
  const sq = target?.closest?.('.beat-square[data-beat-index]');
  const bar = sq?.closest?.('.bar-visual');
  if (!sq || !bar) return null;
  return `${bar.dataset.containerIndex}:${bar.dataset.barIndex}:${sq.dataset.beatIndex}`;
}

function bindGlobalListeners() {
  if (listenersBound) return;
  listenersBound = true;

  window.addEventListener('resize', () => {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const dpr = Math.min(1.5, Math.max(1, window.devicePixelRatio || 1));
    if (worldRenderer && worldCamera) {
      worldRenderer.setPixelRatio(dpr);
      worldRenderer.setSize(w, h, false);
      worldCamera.aspect = w / h;
      worldCamera.updateProjectionMatrix();
    }
    if (beatRenderer && beatCamera) {
      beatRenderer.setPixelRatio(dpr);
      beatRenderer.setSize(w, h, false);
      updateBeatCameraFrustum(w, h);
    }
    if (depthPct > 0) wake(14);
  }, { passive: true });

  const onScrollSync = () => { if (depthPct > 0 && !isSuppressed()) wake(14); };
  window.addEventListener('scroll', onScrollSync, { passive: true });
  document.querySelector('.main-container')?.addEventListener('scroll', onScrollSync, { passive: true });

  // Track pointer hover & press on real .beat-square elements for tactile 3D lift & depress!
  document.addEventListener('pointerover', (e) => {
    if (depthPct <= 0) return;
    const k = resolveBeatKeyFromTarget(e.target);
    if (k !== hoveredKey) { hoveredKey = k; wake(18); }
  }, true);
  document.addEventListener('pointerdown', (e) => {
    if (depthPct <= 0) return;
    const k = resolveBeatKeyFromTarget(e.target);
    if (k) { pressedKey = k; wake(18); }
  }, true);
  ['pointerup', 'pointercancel'].forEach((ev) => {
    document.addEventListener(ev, () => {
      if (pressedKey) { pressedKey = null; wake(18); }
    }, true);
  });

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
    if (depthPct > 0 && !isSuppressed() && worldRenderer && beatRenderer) {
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

  for (const ev of ['trackselectionchanged', 'barstructurechanged', 'historyapplied', 'appstatechange', 'editmodechanged']) {
    document.addEventListener(ev, () => schedule3DSequencerSync());
  }
  AppState.subscribeMusicalMutations?.(() => schedule3DSequencerSync());

  // Observe track wrapper DOM mutations so ANY added track, bar, or beat spawns its 3D beats immediately!
  const tracksRoot = document.getElementById('all-tracks-wrapper');
  if (tracksRoot && typeof MutationObserver !== 'undefined') {
    const mo = new MutationObserver(() => schedule3DSequencerSync());
    mo.observe(tracksRoot, { childList: true, subtree: true });
  }

  // Wake overlay cleanly whenever modals/theme-menu open or close so scissor/clear updates immediately
  document.addEventListener('click', () => { if (depthPct > 0) wake(10); }, true);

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
  if (!mod || !ensureRenderers()) {
    applyDepthCSS();
    wake(16);
    return depthPct;
  }

  buildThemeWorld(activeTheme);
  sync3DBeatBlocks(true);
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
  window.__metro3DStage = {
    set3DDepth,
    set3DTiltLocked,
    get3DDepth,
    sync3DBeatBlocks,
    getStats: () => ({
      tracks: new Set([...beatRegistry.values()].map((v) => v.trackIndex)).size,
      bars: scannerPool.size,
      beats: beatRegistry.size,
      flair: getLightingProfile(activeTheme).flair,
    }),
  };
}
