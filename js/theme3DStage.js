/**
 * theme3DStage.js
 * Option 2 Hybrid 3D Stage & Depth Slider for Metronominal:
 *  - Adds a continuous 3D Scene slider (0%–100%) + quick presets at the bottom of #theme-menu.
 *  - Transforms ALL 18 themes into theme-authentic Three.js WebGL 3D worlds using each
 *    theme's live CSS palette, surface textures, bespoke architectural geometry, lighting,
 *    and a live synchronized 3D beat-block stage that responds strictly to REAL playback
 *    beats and REAL Web Audio energy (never faking audio motion when silent).
 *  - Zero CPU/GPU overhead at 0% (Three.js is lazy-loaded only when depth > 0, and rAF
 *    automatically sleeps when idle/silent).
 *  - Keeps 100% of 2D controls, mobile touch gestures, multi-track tools, and equalizer intact.
 */

import AppState from './appState.js';
import visualBus from './visualBus.js';
import { textureUrl, resolveTextureId, loadSurfacePref } from './surfaceController.js';
import { getVisualBeatSlots } from './beatTiming.js';

const STORAGE_KEY = 'metronominal3DDepth';
const PRESETS = [
  { val: 0, label: 'Off' },
  { val: 35, label: 'Subtle' },
  { val: 70, label: 'Studio' },
  { val: 100, label: 'Full 3D' },
];

let THREE = null;
let threePromise = null;
let depthPct = 0;
let activeTheme = 'default';

let canvasEl = null;
let renderer = null;
let scene = null;
let camera = null;
let worldGroup = null;
let beatGroup = null;
let keyLight = null;
let fillLight = null;
let rimLight = null;
let ambientLight = null;
let textureLoader = null;
const textureCache = new Map();

let beatMeshes = [];
let beatStates = [];
let worldAnimatedNodes = [];
let waveMesh = null;
let waveBasePos = null;

let rafId = null;
let lastFrameMs = 0;
let phaseSec = 0;
let camOffsetX = 0;
let camOffsetY = 0;
let targetCamX = 0;
let targetCamY = 0;
let dirtyFrames = 0;
let webglFailed = false;
let listenersBound = false;
let controlsApi = null;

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
  try {
    localStorage.setItem(STORAGE_KEY, String(clamped));
  } catch { /* ignore */ }
  return clamped;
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

function loadThemeTexture(themeName, tier = '') {
  if (!THREE || !textureLoader) return null;
  const resolved = resolveTextureId(loadSurfacePref().texture, themeName);
  if (!resolved || resolved === 'none') return null;
  const url = textureUrl(resolved, tier);
  if (!url) return null;
  if (textureCache.has(url)) return textureCache.get(url);

  const tex = textureLoader.load(
    url,
    () => { wake(6); },
    undefined,
    () => { /* optional texture */ }
  );
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  textureCache.set(url, tex);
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
      console.warn('Theme3DStage: Three.js unavailable, falling back to CSS 3D depth only.', err);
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
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(48, Math.max(0.1, window.innerWidth / Math.max(1, window.innerHeight)), 0.1, 200);
    camera.position.set(0, 6.5, 13.5);
    camera.lookAt(0, 0.2, 0);

    ambientLight = new THREE.AmbientLight(0xffffff, 0.72);
    keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
    keyLight.position.set(9, 14, 10);
    fillLight = new THREE.PointLight(0x66ccff, 1.1, 45);
    fillLight.position.set(-10, 6, 6);
    rimLight = new THREE.PointLight(0xff66cc, 1.0, 45);
    rimLight.position.set(10, 5, -10);
    scene.add(ambientLight, keyLight, fillLight, rimLight);

    worldGroup = new THREE.Group();
    beatGroup = new THREE.Group();
    scene.add(worldGroup, beatGroup);

    textureLoader = new THREE.TextureLoader();
    return true;
  } catch (err) {
    console.warn('Theme3DStage: WebGL renderer creation failed.', err);
    webglFailed = true;
    return false;
  }
}

/** Build theme-specific 3D world environment for all 18 themes */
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
  const cAlt2 = makeColor(p.alt2, 0xdc143c);

  const skin = themeName === 'random'
    ? (document.body.dataset.randomFx || 'random')
    : (themeName || 'default');

  const isDarkTheme = ['dark', 'hiVis', 'synthwave', 'evangelion01', 'spiderMan'].includes(skin)
    || document.body.classList.contains('is-dark');

  // Atmospheric depth fog matched to the theme's true background
  scene.fog = new THREE.FogExp2(cBg, isDarkTheme ? 0.022 : 0.017);

  // Tune lights per theme mood
  ambientLight.color.copy(isDarkTheme ? cBg.clone().lerp(new THREE.Color(0xffffff), 0.45) : new THREE.Color(0xffffff));
  ambientLight.intensity = isDarkTheme ? 0.78 : 0.96;
  keyLight.color.copy(skin === 'synthwave' ? cAccent : skin === 'evangelion01' ? new THREE.Color(0xff9c33) : new THREE.Color(0xffffff));
  keyLight.intensity = isDarkTheme ? 1.45 : 1.15;
  fillLight.color.copy(cMain);
  fillLight.intensity = isDarkTheme ? 1.5 : 0.85;
  rimLight.color.copy(cAccent);
  rimLight.intensity = isDarkTheme ? 1.65 : 0.9;

  const floorTex = loadThemeTexture(themeName);
  const cardTex = loadThemeTexture(themeName, 'card');

  const addFloor = (color, roughness = 0.75, metalness = 0.15, opacity = 0.92) => {
    const geo = new THREE.PlaneGeometry(76, 76, 1, 1);
    const mat = new THREE.MeshStandardMaterial({
      color,
      map: floorTex || null,
      roughness,
      metalness,
      transparent: opacity < 1,
      opacity,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = -3.4;
    worldGroup.add(mesh);
    return mesh;
  };

  if (skin === 'synthwave') {
    addFloor(new THREE.Color(0x0d0424), 0.55, 0.35, 0.95);
    const grid = new THREE.GridHelper(64, 32, 0x00f5ff, 0xff2ad4);
    grid.position.y = -3.35;
    worldGroup.add(grid);

    // Glowing Outrun horizon sun
    const sun = new THREE.Mesh(
      new THREE.CircleGeometry(6.2, 40),
      new THREE.MeshBasicMaterial({ color: 0xff3da6, transparent: true, opacity: 0.72 })
    );
    sun.position.set(0, 4.2, -26);
    worldGroup.add(sun);
    worldAnimatedNodes.push({ node: sun, type: 'pulseScale', baseScale: 1, audioGain: 0.14 });

    // Flanking wireframe synth mountains
    for (const side of [-1, 1]) {
      const mGeo = new THREE.ConeGeometry(7.2, 9.5, 6);
      const mMat = new THREE.MeshStandardMaterial({
        color: 0x1e0944,
        emissive: side < 0 ? 0x00c8ff : 0xff00c8,
        emissiveIntensity: 0.32,
        wireframe: true,
      });
      for (let i = 0; i < 3; i++) {
        const peak = new THREE.Mesh(mGeo, mMat);
        peak.position.set(side * (12 + i * 4.5), 1.0 - i * 0.4, -10 - i * 7.5);
        peak.rotation.y = i * 0.7;
        worldGroup.add(peak);
        worldAnimatedNodes.push({ node: peak, type: 'audioLift', baseY: peak.position.y, audioGain: 0.8 + i * 0.25 });
      }
    }
  } else if (skin === 'spiderMan') {
    addFloor(new THREE.Color(0x0b1a36), 0.3, 0.65, 0.94);
    const towerMat = new THREE.MeshStandardMaterial({
      color: 0x143266,
      map: floorTex || null,
      roughness: 0.22,
      metalness: 0.72,
      emissive: 0x0b1c3e,
      emissiveIntensity: 0.4,
    });
    const litMat = new THREE.MeshBasicMaterial({ color: 0xffdf9a, transparent: true, opacity: 0.75 });
    const towerCoords = [
      [-13, -12, 4.2, 22, 4.2], [13, -12, 4.2, 24, 4.2],
      [-18, -4, 3.8, 19, 3.8], [18, -4, 3.8, 20, 3.8],
      [-8, -22, 5.0, 28, 5.0], [8, -22, 5.0, 26, 5.0],
    ];
    for (const [x, z, w, h, d] of towerCoords) {
      const bldg = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), towerMat);
      bldg.position.set(x, h / 2 - 4, z);
      worldGroup.add(bldg);
      // Warm lit window bands
      for (let wy = 0; wy < 5; wy++) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.35, d + 0.08), litMat);
        band.position.set(x, 0.5 + wy * 3.1, z);
        worldGroup.add(band);
      }
    }
    // Glowing silver-crimson silk cables spanning the canyon
    const webMat = new THREE.LineBasicMaterial({ color: 0xe8f4ff, transparent: true, opacity: 0.55 });
    for (let i = 0; i < 6; i++) {
      const y = -0.8 + i * 1.45;
      const z = -6 - i * 2.4;
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(-14, y + 1.4, z),
        new THREE.Vector3(0, y - 0.9, z + 1.2),
        new THREE.Vector3(14, y + 1.1, z)
      );
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(20)), webMat);
      worldGroup.add(line);
      worldAnimatedNodes.push({ node: line, type: 'audioLift', baseY: 0, audioGain: 0.25 });
    }
  } else if (skin === 'evangelion01') {
    addFloor(new THREE.Color(0x161224), 0.55, 0.55, 0.96);
    const hexRingMat = new THREE.MeshStandardMaterial({
      color: 0xff8a1e,
      emissive: 0xff6a00,
      emissiveIntensity: 0.65,
      roughness: 0.25,
      metalness: 0.5,
      wireframe: true,
    });
    // Concentric octagonal AT-Field rings
    for (let i = 0; i < 4; i++) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(4.2 + i * 2.2, 4.5 + i * 2.2, 8), hexRingMat);
      ring.position.set(0, 1.4, -13 - i * 2.8);
      ring.rotation.z = (i * Math.PI) / 8;
      worldGroup.add(ring);
      worldAnimatedNodes.push({ node: ring, type: 'spinZ', speed: (i % 2 === 0 ? 1 : -1) * (0.14 + i * 0.04), audioGain: 0.35 });
    }
    // NERV industrial steel monolith pylons
    const pylonMat = new THREE.MeshStandardMaterial({
      color: 0x2d323e,
      map: cardTex || floorTex || null,
      roughness: 0.45,
      metalness: 0.72,
    });
    const neonStripMat = new THREE.MeshBasicMaterial({ color: 0x8dff2a });
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(1.8, 12, 2.2), pylonMat);
        pylon.position.set(side * (10.5 + i * 2.6), 2.5, -5 - i * 6.5);
        worldGroup.add(pylon);
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 11.2, 2.28), neonStripMat);
        strip.position.set(pylon.position.x - side * 0.88, 2.5, pylon.position.z);
        worldGroup.add(strip);
      }
    }
  } else if (skin === 'nierAutomata') {
    addFloor(cBg.clone().lerp(new THREE.Color(0xc8c2aa), 0.35), 0.82, 0.12, 0.94);
    const slabMat = new THREE.MeshStandardMaterial({
      color: cHigh,
      map: cardTex || floorTex || null,
      roughness: 0.68,
      metalness: 0.18,
    });
    const ringMat = new THREE.MeshBasicMaterial({ color: cMain, transparent: true, opacity: 0.55, wireframe: true });
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const slab = new THREE.Mesh(new THREE.BoxGeometry(1.5, 8.5 + (i % 2) * 3, 0.6), slabMat);
      slab.position.set(Math.cos(ang) * 12.5, 1.5, -8 + Math.sin(ang) * 6.5);
      slab.rotation.y = -ang;
      worldGroup.add(slab);
    }
    const hudRing = new THREE.Mesh(new THREE.TorusGeometry(6.8, 0.06, 10, 64), ringMat);
    hudRing.position.set(0, 1.8, -12);
    worldGroup.add(hudRing);
    worldAnimatedNodes.push({ node: hudRing, type: 'spinZ', speed: 0.12, audioGain: 0.25 });
  } else if (skin === 'beach') {
    const waveGeo = new THREE.PlaneGeometry(66, 48, 34, 24);
    waveGeo.rotateX(-Math.PI / 2);
    waveBasePos = new Float32Array(waveGeo.attributes.position.array);
    const waveMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0x0d95ba),
      roughness: 0.22,
      metalness: 0.32,
      transparent: true,
      opacity: 0.84,
      flatShading: true,
    });
    waveMesh = new THREE.Mesh(waveGeo, waveMat);
    waveMesh.position.set(0, -3.2, -4);
    worldGroup.add(waveMesh);

    const sun = new THREE.Mesh(
      new THREE.SphereGeometry(3.4, 24, 24),
      new THREE.MeshBasicMaterial({ color: 0xffc86b, transparent: true, opacity: 0.82 })
    );
    sun.position.set(8, 7.5, -26);
    worldGroup.add(sun);
  } else if (skin === 'dark') {
    addFloor(new THREE.Color(0x080d1a), 0.7, 0.3, 0.92);
    // 3D Starfield cloud
    const starCount = 320;
    const positions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 60;
      positions[i * 3 + 1] = -2 + Math.random() * 26;
      positions[i * 3 + 2] = -4 - Math.random() * 44;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xbce2ff, size: 0.24, transparent: true, opacity: 0.85 }));
    worldGroup.add(stars);
    worldAnimatedNodes.push({ node: stars, type: 'spinY', speed: 0.025, audioGain: 0.04 });

    // Armillary celestial rings
    for (let i = 0; i < 3; i++) {
      const arm = new THREE.Mesh(
        new THREE.TorusGeometry(5.5 + i * 2.1, 0.055, 10, 64),
        new THREE.MeshStandardMaterial({ color: i === 1 ? 0xfde047 : 0x88cfff, emissive: 0x3b82f6, emissiveIntensity: 0.35 })
      );
      arm.position.set(0, 2.2, -14);
      arm.rotation.set(0.4 + i * 0.5, i * 0.7, 0);
      worldGroup.add(arm);
      worldAnimatedNodes.push({ node: arm, type: 'spinY', speed: (i % 2 ? -1 : 1) * 0.11, audioGain: 0.2 });
    }
  } else if (skin === 'gundam') {
    addFloor(new THREE.Color(0xdbe2ea), 0.52, 0.55, 0.94);
    const trussMat = new THREE.MeshStandardMaterial({ color: 0x0050a0, map: cardTex || null, metalness: 0.65, roughness: 0.35 });
    const warnMat = new THREE.MeshStandardMaterial({ color: 0xd49b00, metalness: 0.4, roughness: 0.45 });
    for (const side of [-1, 1]) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.4, 13, 1.4), trussMat);
      frame.position.set(side * 11.5, 3, -9);
      worldGroup.add(frame);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.7, 1.6), warnMat);
      bar.position.set(side * 11.5, -1.6, -9);
      worldGroup.add(bar);
    }
    const servoRing = new THREE.Mesh(
      new THREE.TorusGeometry(6.5, 0.08, 12, 48),
      new THREE.MeshBasicMaterial({ color: 0xcc0000, transparent: true, opacity: 0.55 })
    );
    servoRing.position.set(0, 2.4, -14);
    worldGroup.add(servoRing);
    worldAnimatedNodes.push({ node: servoRing, type: 'spinZ', speed: 0.15, audioGain: 0.3 });
  } else if (skin === 'helloKitty') {
    addFloor(new THREE.Color(0xffd7e6), 0.85, 0.05, 0.94);
    const knotMat = new THREE.MeshStandardMaterial({ color: 0xff4d88, roughness: 0.32, metalness: 0.1 });
    const pearlMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.18, metalness: 0.25 });
    for (const side of [-1, 1]) {
      const bow = new THREE.Mesh(new THREE.TorusKnotGeometry(1.8, 0.42, 48, 10, 2, 3), knotMat);
      bow.position.set(side * 9.5, 2.8, -11);
      worldGroup.add(bow);
      worldAnimatedNodes.push({ node: bow, type: 'spinY', speed: side * 0.22, audioGain: 0.25 });
    }
    for (let i = 0; i < 10; i++) {
      const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 16), pearlMat);
      pearl.position.set((i - 4.5) * 3.1, 0.5 + (i % 3) * 1.4, -13 - (i % 2) * 3);
      worldGroup.add(pearl);
      worldAnimatedNodes.push({ node: pearl, type: 'audioLift', baseY: pearl.position.y, audioGain: 0.55 });
    }
  } else if (skin === 'iceCream') {
    addFloor(new THREE.Color(0xe9c492), 0.88, 0.05, 0.95);
    const grid = new THREE.GridHelper(64, 32, 0xb87b3e, 0xd49d60);
    grid.position.y = -3.35;
    worldGroup.add(grid);
    const scoopColors = [0xffa6c9, 0x9ef0d4, 0xfff0a8, 0xd7b3ff];
    for (let i = 0; i < 8; i++) {
      const scoop = new THREE.Mesh(
        new THREE.SphereGeometry(1.35 + (i % 2) * 0.4, 20, 20),
        new THREE.MeshStandardMaterial({ color: scoopColors[i % scoopColors.length], roughness: 0.65 })
      );
      scoop.position.set((i - 3.5) * 3.8, -0.6 + (i % 3) * 1.5, -13 - (i % 2) * 3);
      worldGroup.add(scoop);
      worldAnimatedNodes.push({ node: scoop, type: 'audioLift', baseY: scoop.position.y, audioGain: 0.45 });
    }
  } else {
    // Architectural themed stage for Pistachio (default), Hi-Vis, Tuxedo, Pastel, Colorblind, Comic, Manga, AriZona, Random
    addFloor(cBg.clone().lerp(cHigh, isDarkTheme ? 0.12 : 0.22), 0.72, isDarkTheme ? 0.45 : 0.14, 0.94);
    const grid = new THREE.GridHelper(56, 28, cMain, cAlt1);
    grid.position.y = -3.36;
    grid.material.transparent = true;
    grid.material.opacity = isDarkTheme ? 0.38 : 0.22;
    worldGroup.add(grid);

    const shapeMatA = new THREE.MeshStandardMaterial({
      color: cMain,
      map: cardTex || null,
      roughness: skin === 'tuxedo' ? 0.22 : 0.58,
      metalness: skin === 'tuxedo' || skin === 'hiVis' ? 0.55 : 0.15,
    });
    const shapeMatB = new THREE.MeshStandardMaterial({
      color: cAccent,
      roughness: 0.42,
      metalness: 0.22,
    });

    const geometries = skin === 'colorblind' || skin === 'random'
      ? [new THREE.OctahedronGeometry(1.4), new THREE.ConeGeometry(1.2, 2.4, 6), new THREE.TorusGeometry(1.1, 0.32, 12, 24)]
      : skin === 'comicBook' || skin === 'manga'
        ? [new THREE.BoxGeometry(2.1, 6.2, 2.1), new THREE.BoxGeometry(1.6, 4.4, 1.6)]
        : [new THREE.IcosahedronGeometry(1.35, 0), new THREE.CylinderGeometry(0.9, 1.1, 6.4, 8)];

    for (let i = 0; i < 6; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const rank = Math.floor(i / 2);
      const geo = geometries[i % geometries.length].clone();
      const mesh = new THREE.Mesh(geo, i % 2 === 0 ? shapeMatA : shapeMatB);
      mesh.position.set(side * (9.5 + rank * 3.2), 0.8 + rank * 1.1, -8 - rank * 5.2);
      worldGroup.add(mesh);
      if (skin === 'comicBook' || skin === 'manga') {
        const edges = new THREE.LineSegments(
          new THREE.EdgesGeometry(geo),
          new THREE.LineBasicMaterial({ color: 0x111115 })
        );
        mesh.add(edges);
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
  const btnTex = loadThemeTexture(activeTheme, 'btn');

  const totalSpan = Math.min(18, Math.max(7.5, count * 1.15));
  const spacing = totalSpan / count;
  const blockW = Math.max(0.26, spacing * 0.72);
  const rests = new Set(bar.rests || []);
  const velocities = bar.velocities || {};

  for (let i = 0; i < count; i++) {
    const slot = slots[i];
    const isRest = rests.has(slot.index);
    const vel = velocities[slot.index] ?? (slot.mainBeat ? 0.9 : 0.65);
    const isAccent = !isRest && vel >= 0.95;
    const baseH = isRest ? 0.22 : isAccent ? 1.18 : slot.mainBeat ? 0.85 : 0.56;
    const baseColor = isRest ? cAlt1.clone().multiplyScalar(0.45) : isAccent ? cAccent : slot.mainBeat ? cMain : cHigh;

    const geo = new THREE.BoxGeometry(blockW, baseH, 0.92);
    const mat = new THREE.MeshStandardMaterial({
      color: baseColor,
      map: btnTex || null,
      emissive: baseColor,
      emissiveIntensity: isRest ? 0.04 : 0.16,
      roughness: 0.36,
      metalness: 0.22,
    });
    const mesh = new THREE.Mesh(geo, mat);
    const x = -totalSpan / 2 + spacing * (i + 0.5);
    const baseY = -3.35 + baseH / 2;
    mesh.position.set(x, baseY, 1.4);
    beatGroup.add(mesh);

    beatMeshes.push(mesh);
    beatStates.push({ baseY, baseH, pulse: 0, isRest });
  }
  wake(8);
}

function trigger3DBeatPulse(beatIndex) {
  if (!beatStates.length || depthPct <= 0 || isSuppressed()) return;
  const idx = ((Number(beatIndex) || 0) % beatStates.length + beatStates.length) % beatStates.length;
  const st = beatStates[idx];
  if (st && !st.isRest) {
    st.pulse = 1;
    wake(36);
  }
}

function applyDepthCSS() {
  const norm = isSuppressed() ? 0 : depthPct / 100;
  document.documentElement.style.setProperty('--theme-3d-depth', norm.toFixed(3));
  document.body?.classList.toggle('theme-3d-active', norm > 0);
  document.body.dataset.theme3dDepth = String(Math.round(norm * 100));
  if (canvasEl) {
    const show = norm > 0 && !webglFailed;
    canvasEl.style.display = show ? 'block' : 'none';
    canvasEl.style.opacity = show ? String(Math.min(1, 0.22 + norm * 0.78)) : '0';
  }
}

function wake(frames = 24) {
  dirtyFrames = Math.max(dirtyFrames, frames);
  if (rafId === null && depthPct > 0 && !isSuppressed() && renderer && !document.hidden) {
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
  if (depthPct <= 0 || isSuppressed() || !renderer || !scene || !camera || document.hidden) return;

  const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameMs) / 1000));
  lastFrameMs = now;
  const norm = depthPct / 100;

  // Strictly real audio energy (0 when silent — zero fake equalizer bounce!)
  const audio = visualBus.audio;
  const realEnergy = audio.isPlaying ? Math.min(1, audio.energy * 1.45 + audio.beatPulse * 0.4) : 0;
  const realLow = audio.isPlaying ? Math.min(1, audio.low * 1.6) : 0;

  // Smooth camera parallax toward pointer
  const p = visualBus.pointer;
  if (p.inside && p.active > 0.02) {
    targetCamX = (p.nx - 0.5) * 3.4 * norm;
    targetCamY = (0.5 - p.ny) * 1.9 * norm;
  } else {
    targetCamX = 0;
    targetCamY = 0;
  }
  camOffsetX += (targetCamX - camOffsetX) * Math.min(1, dt * 6);
  camOffsetY += (targetCamY - camOffsetY) * Math.min(1, dt * 6);

  // Interpolate camera elevation & perspective smoothly with the 3D slider
  const baseY = 10.5 - norm * 5.2;
  const baseZ = 15.8 - norm * 3.4;
  camera.fov = 38 + norm * 16;
  camera.updateProjectionMatrix();
  camera.position.set(camOffsetX, baseY + camOffsetY, baseZ);
  camera.lookAt(0, -1.2 + norm * 1.1, -2.5);

  // Update world geometry — calm gentle ambient rotation when playing or moving, zero fake audio jump when silent
  const motionScale = audio.isPlaying ? (1 + realEnergy * 1.2) : 0.25;
  phaseSec += dt * motionScale;

  for (const item of worldAnimatedNodes) {
    if (item.type === 'spinZ') {
      item.node.rotation.z += dt * item.speed * (0.4 + realEnergy * item.audioGain * 4);
    } else if (item.type === 'spinY') {
      item.node.rotation.y += dt * item.speed * (0.4 + realEnergy * item.audioGain * 4);
    } else if (item.type === 'audioLift') {
      const lift = realLow * item.audioGain * norm * 1.8;
      item.node.position.y = item.baseY + lift;
    } else if (item.type === 'pulseScale') {
      const s = item.baseScale + realLow * item.audioGain * norm;
      item.node.scale.set(s, s, 1);
    }
  }

  if (waveMesh && waveBasePos) {
    const pos = waveMesh.geometry.attributes.position;
    const amp = (0.18 + realLow * 0.85) * norm;
    for (let i = 0; i < pos.count; i++) {
      const bx = waveBasePos[i * 3];
      const bz = waveBasePos[i * 3 + 2];
      pos.setY(i, Math.sin(bx * 0.35 + phaseSec * 1.6) * Math.cos(bz * 0.3 + phaseSec * 1.1) * amp);
    }
    pos.needsUpdate = true;
    waveMesh.geometry.computeVertexNormals();
  }

  // Update synchronized 3D beat blocks
  let anyBeatMoving = false;
  for (let i = 0; i < beatMeshes.length; i++) {
    const mesh = beatMeshes[i];
    const st = beatStates[i];
    if (st.pulse > 0.004) {
      st.pulse *= Math.pow(0.06, dt);
      anyBeatMoving = true;
    } else {
      st.pulse = 0;
    }
    const lift = st.pulse * (1.25 + norm * 1.15);
    const scaleY = 1 + st.pulse * (0.45 + norm * 0.55);
    mesh.position.y = st.baseY + lift;
    mesh.scale.set(1 + st.pulse * 0.14, scaleY, 1 + st.pulse * 0.14);
    if (mesh.material) {
      mesh.material.emissiveIntensity = st.isRest ? 0.04 : (0.16 + st.pulse * 1.05 + realEnergy * 0.2);
    }
  }

  // Subtle dynamic light boost strictly on real audio energy
  if (rimLight) rimLight.intensity = (0.9 + realEnergy * 1.4) * (0.5 + norm * 0.5);

  renderer.render(scene, camera);

  // Demand-driven sleep: stay alive while playing, beat pulsing, pointer moving, or settling
  const camSettling = Math.abs(targetCamX - camOffsetX) > 0.008 || Math.abs(targetCamY - camOffsetY) > 0.008;
  if (dirtyFrames > 0) dirtyFrames--;
  if (audio.isPlaying || anyBeatMoving || camSettling || dirtyFrames > 0 || (waveMesh && norm > 0)) {
    rafId = requestAnimationFrame(renderLoop);
  }
}

function bindGlobalListeners() {
  if (listenersBound) return;
  listenersBound = true;

  window.addEventListener('resize', () => {
    if (!renderer || !camera) return;
    renderer.setPixelRatio(Math.min(1.75, Math.max(1, window.devicePixelRatio || 1)));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = Math.max(0.1, window.innerWidth / Math.max(1, window.innerHeight));
    camera.updateProjectionMatrix();
    wake(6);
  }, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopLoop();
    else if (depthPct > 0 && !isSuppressed()) wake(10);
  });

  document.addEventListener('themeapplied', (e) => {
    activeTheme = e.detail?.themeName || AppState.getCurrentTheme?.() || 'default';
    applyDepthCSS();
    if (depthPct > 0 && !isSuppressed() && renderer) {
      buildThemeWorld(activeTheme);
      sync3DBeatBlocks();
      wake(18);
    }
  });

  document.addEventListener('metronomebeatprogress', (e) => {
    if (e.detail?.stopped) return;
    trigger3DBeatPulse(e.detail?.beat);
  });

  document.addEventListener('trackselectionchanged', () => {
    if (depthPct > 0 && renderer) sync3DBeatBlocks();
  });
  document.addEventListener('barstructurechanged', () => {
    if (depthPct > 0 && renderer) sync3DBeatBlocks();
  });
  AppState.subscribeMusicalMutations?.(() => {
    if (depthPct > 0 && renderer) sync3DBeatBlocks();
  });

  visualBus.subscribePointer(() => {
    if (depthPct > 0 && !isSuppressed() && renderer) wake(18);
  });
  visualBus.subscribeBeat(() => {
    if (depthPct > 0 && !isSuppressed() && renderer) wake(24);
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

  const mod = await ensureThree();
  if (!mod || !ensureRenderer()) {
    applyDepthCSS();
    return depthPct;
  }

  buildThemeWorld(activeTheme);
  sync3DBeatBlocks();
  applyDepthCSS();
  wake(24);
  return depthPct;
}

export function get3DDepth() {
  return depthPct;
}

/** Mount the 3D Scene depth slider at the bottom of #theme-menu */
export function mount3DStageControls(themeMenu) {
  if (!themeMenu || themeMenu.querySelector('.theme-3d-controls')) {
    return controlsApi || { sync() {}, getDepth: () => depthPct };
  }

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

  const readout = document.createElement('output');
  readout.className = 'theme-3d-readout';
  readout.htmlFor = 'theme-3d-depth-slider';
  readout.textContent = 'Off';

  head.append(label, readout);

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
    btn.addEventListener('click', () => {
      void set3DDepth(preset.val);
    });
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
  window.__metro3DStage = { set3DDepth, get3DDepth, sync3DBeatBlocks };
}
