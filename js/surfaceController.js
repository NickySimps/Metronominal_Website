/**
 * surfaceController.js
 * Decoupled achromatic (Mode LA grayscale+alpha) surface textures controller.
 * Ported from A Better Gallery (surfaces.js + Pass 4 512px materials).
 *
 * Guarantees:
 * - Zero baked color: works cleanly with any color palette independently.
 * - Sits at z-index -2 behind #background-oscilloscope (-1) so all 16
 *   visualizer/equalizer modes render cleanly on top of the surface texture.
 * - Auto-disabled under forced-colors: active, prefers-contrast: more, or 3D mode.
 */

export const SURFACES = [
  { id: 'default', label: 'Wood Grain (8-Plank)', home: 'Pistachio', tileSize: 512, cardSize: 256, btnSize: 256, mode: 'piece' },
  { id: 'dark', label: 'Anodized Alloy', home: 'Dark', tileSize: 256, cardSize: 256, btnSize: 256, mode: 'piece' },
  { id: 'hiVis', label: 'Diamond Plate', home: 'Hi-Vis', tileSize: 256, cardSize: 256, btnSize: 256, mode: 'piece' },
  { id: 'synthwave', label: 'CRT Scanlines', home: 'Synthwave', tileSize: 256, cardSize: 256, btnSize: 256, mode: 'piece' },
  { id: 'gundam', label: 'Distressed Armor', home: 'Gundam', tileSize: 1024, cardSize: 256, btnSize: 256, mode: 'piece' },
  { id: 'helloKitty', label: 'Puffy Quilted Satin', home: 'Hello Kitty', tileSize: 512, cardSize: 160, btnSize: 96, mode: 'world' },
  { id: 'beach', label: 'Sand & Ocean Water', home: 'Beach', tileSize: 512, cardSize: 256, btnSize: 256, mode: 'piece' },
  { id: 'iceCream', label: 'Waffle & Sandwich', home: 'Ice Cream', tileSize: 512, cardSize: 256, btnSize: 256, mode: 'world' },
  { id: 'tuxedo', label: 'Herringbone Silk', home: 'Tuxedo', tileSize: 512, cardSize: 256, btnSize: 256, mode: 'piece' },
  { id: 'pastel', label: 'Watercolor Paper', home: 'Pastel', tileSize: 512, cardSize: 512, btnSize: 256, mode: 'piece' },
  { id: 'colorblind', label: 'Drafting Vellum', home: 'Colorblind', tileSize: 256, cardSize: 256, btnSize: 256, mode: 'piece' },
  { id: 'comicBook', label: 'Halftone & Hatch', home: 'Comic Book', tileSize: 512, cardSize: 256, btnSize: 256, mode: 'piece' },
  { id: 'manga', label: 'Washi Screentone', home: 'Manga', tileSize: 512, cardSize: 256, btnSize: 256, mode: 'piece' },
  { id: 'arizonaTea', label: 'Chilled Can & Dew', home: 'AriZona', tileSize: 512, cardSize: 512, btnSize: 256, mode: 'piece' },
  { id: 'nierAutomata', label: 'Tactical HUD Grid', home: 'Automata', tileSize: 512, cardSize: 256, btnSize: 256, mode: 'piece' },
  { id: 'evangelion01', label: 'Hex Mecha Armor', home: 'Robot', tileSize: 512, cardSize: 256, btnSize: 256, mode: 'piece' },
  { id: 'spiderMan', label: 'Skyscraper Glass', home: 'Spider', tileSize: 512, cardSize: 256, btnSize: 256, mode: 'world' },
  { id: 'random', label: 'Artist Canvas', home: 'Random', tileSize: 256, cardSize: 256, btnSize: 256, mode: 'piece' },
];

let nextPieceSeq = 1;

/**
 * Stamps deterministic unique golden-ratio UV offsets (--tex-ox, --tex-oy) on every
 * container, button, and beat square so organic "piece" materials (Pistachio wood,
 * Beach driftwood, Pastel paper, AriZona crackle, Random stone) carve each control
 * out of a different part of the large 1024px/512px sheet with zero repeating stamps.
 */
export function assignPieceTextureOffsets(root = document) {
  if (!root?.querySelectorAll) return;
  const targets = root.querySelectorAll(
    '.track, .control-card-group, .bar-display-container, .mt-workspace-bar, .sticky-edit-filter-bar, #personal-monitoring, #rehearsal-tools-panel, .track button, .track .sound-label, .beat-square, .top-controls-area button, .tempo-settings button, #start-stop-btn, #add-track-btn, .ux-meter-btn, .mt-workspace-bar button, .sticky-edit-filter-bar button, #personal-monitoring button, #rehearsal-tools-panel button'
  );
  targets.forEach((el) => {
    if (el.dataset.texSeeded === '1') return;
    el.dataset.texSeeded = '1';
    const n = nextPieceSeq++;
    const ox = Math.round(((n * 193) % 499));
    const oy = Math.round(((n * 307 + 71) % 491));
    el.style.setProperty('--tex-ox', `-${ox}px`);
    el.style.setProperty('--tex-oy', `-${oy}px`);
  });
}

const SURFACE_BY_ID = new Map(SURFACES.map((s) => [s.id, s]));
const STRENGTHS = [
  { id: 'off', label: 'Off' },
  { id: 'subtle', label: 'Subtle' },
  { id: 'medium', label: 'Med' },
  { id: 'bold', label: 'Bold' },
];
const STRENGTH_IDS = new Set(STRENGTHS.map((s) => s.id));
const STORAGE_KEY = 'metronominalSurfacePref';
const preloaded = new Set();

export function textureUrl(id, tier = '') {
  if (!SURFACE_BY_ID.has(id)) return '';
  const suffix = tier === 'card' ? '_card' : tier === 'btn' ? '_btn' : '';
  const rel = `assets/textures/${id}${suffix}.png`;
  if (typeof document !== 'undefined' && document.baseURI) {
    return new URL(rel, document.baseURI).href;
  }
  return rel;
}

export function preloadTexture(id) {
  for (const tier of ['', 'card', 'btn']) {
    const url = textureUrl(id, tier);
    if (!url || preloaded.has(url)) continue;
    preloaded.add(url);
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
  }
}

export function normalizeSurfacePref(pref = {}) {
  const rawTex = pref?.texture;
  const texture = rawTex === 'none' || rawTex === 'auto' || SURFACE_BY_ID.has(rawTex) ? rawTex : 'auto';
  const rawStr = pref?.strength;
  const strength = STRENGTH_IDS.has(rawStr) ? rawStr : 'medium';
  return { texture, strength };
}

export function loadSurfacePref() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return normalizeSurfacePref(parsed);
  } catch {
    return { texture: 'auto', strength: 'medium' };
  }
}

export function saveSurfacePref(pref) {
  const norm = normalizeSurfacePref(pref);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(norm));
  } catch { /* ignore storage quota errors */ }
  return norm;
}

export function resolveTextureId(texturePref, themeName) {
  if (texturePref === 'none' || themeName === '3dRoom') return 'none';
  if (SURFACE_BY_ID.has(texturePref)) return texturePref;
  return SURFACE_BY_ID.has(themeName) ? themeName : 'default';
}

function ensureSurfaceLayer(body = document.body) {
  let layer = document.getElementById('surface-texture');
  if (!layer) {
    layer = document.createElement('div');
    layer.id = 'surface-texture';
    layer.setAttribute('aria-hidden', 'true');
    body.prepend(layer);
  }
  return layer;
}

export function applySurface(body, themeName, pref = loadSurfacePref()) {
  if (!body) return null;
  const norm = normalizeSurfacePref(pref);
  const resolved = resolveTextureId(norm.texture, themeName);
  ensureSurfaceLayer(body);

  body.dataset.texturePref = norm.texture;
  body.dataset.texture = resolved;
  body.dataset.textureStrength = norm.strength;

  if (resolved === 'none' || norm.strength === 'off') {
    body.dataset.textureMode = 'none';
    body.style.setProperty('--surface-texture', 'none');
    body.style.setProperty('--surface-card-texture', 'none');
    body.style.setProperty('--surface-btn-texture', 'none');
  } else {
    const meta = SURFACE_BY_ID.get(resolved);
    preloadTexture(resolved);
    body.dataset.textureMode = meta?.mode || 'piece';
    const isHK = resolved === 'helloKitty';
    body.style.setProperty('--surface-texture', `url("${textureUrl(resolved)}")`);
    body.style.setProperty('--surface-card-texture', `url("${textureUrl(resolved, isHK ? '' : 'card')}")`);
    body.style.setProperty('--surface-btn-texture', `url("${textureUrl(resolved, isHK ? '' : 'btn')}")`);
    body.style.setProperty('--surface-tile-size', `${meta?.tileSize || 512}px`);
    body.style.setProperty('--surface-card-size', `${meta?.cardSize || 512}px`);
    body.style.setProperty('--surface-btn-size', `${meta?.btnSize || 256}px`);
    assignPieceTextureOffsets(document);
  }
  return { ...norm, resolved };
}

export function mountSurfaceControls(themeMenu, { getThemeName }) {
  if (!themeMenu || themeMenu.querySelector('.surface-controls')) return { sync() {} };

  let currentPref = loadSurfacePref();

  const section = document.createElement('div');
  section.className = 'surface-controls';
  section.setAttribute('role', 'group');
  section.setAttribute('aria-label', 'Surface texture');

  const header = document.createElement('div');
  header.className = 'surface-controls-head';
  const label = document.createElement('label');
  label.htmlFor = 'surface-texture-select';
  label.textContent = 'Texture:';
  const select = document.createElement('select');
  select.id = 'surface-texture-select';
  select.className = 'surface-select';
  select.setAttribute('aria-label', 'Choose surface texture');

  const options = [
    { id: 'auto', label: 'Theme Default' },
    { id: 'none', label: 'None (Smooth)' },
    ...SURFACES.map((s) => ({ id: s.id, label: s.label })),
  ];
  for (const opt of options) {
    const el = document.createElement('option');
    el.value = opt.id;
    el.textContent = opt.label;
    select.appendChild(el);
  }
  header.append(label, select);

  const strengthRow = document.createElement('div');
  strengthRow.className = 'surface-strength-row';
  strengthRow.setAttribute('role', 'group');
  strengthRow.setAttribute('aria-label', 'Texture strength');

  const strengthButtons = [];
  for (const s of STRENGTHS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.surfaceStrength = s.id;
    btn.textContent = s.label;
    btn.addEventListener('click', () => {
      currentPref = saveSurfacePref({ ...currentPref, strength: s.id });
      applySurface(document.body, getThemeName(), currentPref);
      sync();
    });
    strengthRow.appendChild(btn);
    strengthButtons.push(btn);
  }

  select.addEventListener('change', () => {
    const nextTex = select.value;
    const nextStrength = nextTex !== 'none' && currentPref.strength === 'off' ? 'medium' : currentPref.strength;
    currentPref = saveSurfacePref({ texture: nextTex, strength: nextStrength });
    applySurface(document.body, getThemeName(), currentPref);
    sync();
  });

  section.append(header, strengthRow);
  themeMenu.appendChild(section);

  function sync(nextPref = currentPref) {
    currentPref = normalizeSurfacePref(nextPref);
    select.value = currentPref.texture;
    for (const btn of strengthButtons) {
      btn.setAttribute('aria-pressed', String(btn.dataset.surfaceStrength === currentPref.strength));
    }
  }

  sync(currentPref);
  return {
    sync,
    getPref: () => currentPref,
  };
}
