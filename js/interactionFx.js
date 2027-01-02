/* Pass 4 Interactive Feedback FX Controller (Zero Cursor Follower)
 *
 * Implements 4 demand-driven, 0%-idle-CPU interaction channels across all 16 themes:
 *   1. Scroll-Reactive Material Parallax + Velocity Margin Cues (Beach sand shift, Manga tapered
 *      speed lines, Gundam altitude ticks, AriZona/Pistachio margin petals, Tuxedo gold sheen)
 *   2. Dynamic World-Space Environmental Canvas (#abgAmbientCanvas at z-index: -1 — NEVER overlaps
 *      photos!) + Directional Theme-Appropriate Cast Shadows beneath nearby photo tiles:
 *      - Dark: jumps dynamically between fixed sky constellations as you move
 *      - Synthwave: rolling CRT phosphor static strictly UNDER stationary screen scanlines
 *      - Gundam: autonomous UC panoramic targeting servo that chases, leads & locks onto cursor
 *      - Beach: physical sand displacement wake with sunlit crests that slowly settles back
 *      - Ice Cream: lingering glossy pastel ice-cream smears + sprinkles that softly melt away
 *      - Comic Book: world-locked 45-deg Ben-Day halftone dot shading & CMYK pop-art shadows
 *      - Manga: 26-bristle spring fude brush with paper-tooth kasure breaks & differential water/carbon nijimi bleed
 *      - Pastel: Tyler Hobbs-style subdivided watercolor-on-paper bleed with wet-edge pigment pooling & multiply glazing
 *      - Original: Outlaw Star cascading hexagonal Leyline bridge cells
 *      - Pistachio (default): swaying komorebi dappled sunlight & breeze-stirred canopy shadows
 *      - Tuxedo: brushed silk specular wave + fleeting champagne-gold motes
 *      - AriZona: drifting sakura petals + expanding turquoise-gold tea-tin ripples
 *      - Hello Kitty: trailing blush silk ribbon + pearlescent sparkles
 *      - Randomize: kinetic Bauhaus geometric nodes spinning/pulsing as you pass
 *      - High Visibility: crisp zero-blur yellow/white tactical sonar grid & intersection ticks
 *      - Colorblind: Okabe-Ito colorblind-safe contour rings & redundant shape-coded field markers
 *   3. Theme-Native Selection Lock-On Burst + Styled Drag-Select Marquee
 *   4. Smooth "Magnetic" Keyboard Focus Ring Glide (FLIP eye-trace)
 */

import visualBus from './visualBus.js';
import { getViewportGL } from './viewportGL.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const _fxMqReduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
const _fxMqForced = typeof matchMedia === 'function' ? matchMedia('(forced-colors: active)') : null;

function fxMode() {
  if (_fxMqReduced?.matches || _fxMqForced?.matches) return 'off';
  if (document.body.dataset.plate === '3dRoom') return 'off';
  return document.body.dataset.interactionFx || 'full';
}

const FX_STORAGE_KEY = 'metronominalInteractionFx';
const FX_MODES = [
  { id: 'off', label: 'Off' },
  { id: 'subtle', label: 'Subtle' },
  { id: 'full', label: 'Full' },
];
const FX_MODE_IDS = new Set(FX_MODES.map((m) => m.id));

export function loadInteractionFxPref() {
  try {
    const saved = localStorage.getItem(FX_STORAGE_KEY);
    return FX_MODE_IDS.has(saved) ? saved : 'full';
  } catch {
    return 'full';
  }
}

export function applyInteractionFxPref(mode = loadInteractionFxPref()) {
  const norm = FX_MODE_IDS.has(mode) ? mode : 'full';
  document.body.dataset.interactionFx = norm;
  try {
    localStorage.setItem(FX_STORAGE_KEY, norm);
  } catch { /* ignore */ }
  return norm;
}

export function mountInteractionFxControls(themeMenu) {
  if (!themeMenu || themeMenu.querySelector('.fx-controls')) return { sync() {} };
  let current = applyInteractionFxPref(loadInteractionFxPref());

  const section = document.createElement('div');
  section.className = 'fx-controls';
  section.setAttribute('role', 'group');
  section.setAttribute('aria-label', 'Cursor effects');

  const label = document.createElement('span');
  label.className = 'fx-controls-label';
  label.textContent = 'Cursor FX:';

  const row = document.createElement('div');
  row.className = 'fx-mode-row';
  const buttons = [];
  for (const m of FX_MODES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.interactionFxMode = m.id;
    btn.textContent = m.label;
    btn.addEventListener('click', () => {
      current = applyInteractionFxPref(m.id);
      sync();
    });
    row.appendChild(btn);
    buttons.push(btn);
  }

  section.append(label, row);
  themeMenu.appendChild(section);

  function sync(next = current) {
    current = FX_MODE_IDS.has(next) ? next : 'full';
    for (const btn of buttons) {
      btn.setAttribute('aria-pressed', String(btn.dataset.interactionFxMode === current));
    }
  }
  sync(current);
  return { sync, getMode: () => current };
}

function skinId() {
  const s = document.body.dataset.plate || document.body.dataset.skin || 'original';
  return s === 'random' ? (document.body.dataset.randomFx || 'random') : s;
}

/** 1. Scroll-Reactive Texture Parallax + Margin Velocity Cues */
export function initScrollFX(texEl = document.getElementById('surface-texture') || document.getElementById('surfaceTexture') || document.getElementById('texBg')) {
  const scrollContainer = document.querySelector('.main-container');
  const getScrollY = () => {
    if (scrollContainer && scrollContainer.scrollHeight > scrollContainer.clientHeight + 2) {
      return scrollContainer.scrollTop;
    }
    return window.scrollY;
  };
  const getMaxScroll = () => {
    if (scrollContainer && scrollContainer.scrollHeight > scrollContainer.clientHeight + 2) {
      return Math.max(1, scrollContainer.scrollHeight - scrollContainer.clientHeight);
    }
    return Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  };
  let rail = document.getElementById('abgScrollRail');
  if (!rail) {
    rail = document.createElement('div');
    rail.id = 'abgScrollRail';
    rail.setAttribute('aria-hidden', 'true');
    rail.innerHTML =
      '<div class="railGutterL"></div><div class="railGutterR"></div>' +
      '<div class="railTicks"></div><div class="railTrack"><div class="railPip"></div></div>' +
      '<div class="railEdge"></div>';
    document.body.append(rail);
  }
  const pip = rail.querySelector('.railPip');
  const track = rail.querySelector('.railTrack');
  let lastY = getScrollY();
  let lastT = performance.now();
  let hideTimer = 0;
  let moteCooldown = 0;
  let raf = 0;
  let cachedMaxScroll = 1;
  let cachedTrackH = 164;
  let scrollMetricsDirty = true;
  window.addEventListener('resize', () => { scrollMetricsDirty = true; }, { passive: true });

  function spawnMarginMote(skin, dir) {
    if (fxMode() !== 'full') return;
    if (!['beach', 'default', 'arizonaTea', 'pastel', 'helloKitty', 'iceCream'].includes(skin)) return;
    const now = performance.now();
    if (now - moteCooldown < 240) return;
    moteCooldown = now;

    const onRight = Math.random() < 0.5;
    const x = onRight ? window.innerWidth - 18 - Math.random() * 14 : 8 + Math.random() * 14;
    const y = 110 + Math.random() * Math.max(120, window.innerHeight - 220);

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('viewBox', '-10 -10 20 20');
    svg.setAttribute('class', 'scrollMote');
    svg.style.left = `${x}px`;
    svg.style.top = `${y}px`;

    const markup =
      skin === 'beach'
        ? '<circle cx="0" cy="0" r="2.6" fill="#fff6cc"/>'
        : skin === 'arizonaTea'
          ? '<path d="M0-7C4-5 5-1 2.5 3.5L0 6L-2.5 3.5C-5-1-4-5 0-7Z" fill="#ff85b5" stroke="#b82d62" stroke-width=".7"/>'
          : skin === 'default'
            ? '<circle cx="0" cy="0" r="2.6" fill="#fff9c4"/>'
            : skin === 'iceCream'
              ? '<rect x="-5" y="-2" width="10" height="4" rx="2" fill="#ff69b4"/>'
              : '<path d="M0-7Q1-1 7 0Q1 1 0 7Q-1 1-7 0Q-1-1 0-7Z" fill="#ffe6f0"/>';
    svg.innerHTML = markup;
    rail.append(svg);

    const dy = dir * -(26 + Math.random() * 28);
    const dx = (onRight ? -1 : 1) * (6 + Math.random() * 10);
    const anim = svg.animate(
      [
        { transform: 'translate(0,0) scale(.5) rotate(0deg)', opacity: 0 },
        { transform: `translate(${dx * 0.5}px,${dy * 0.5}px) scale(1) rotate(${dir * 35}deg)`, opacity: 0.9, offset: 0.35 },
        { transform: `translate(${dx}px,${dy}px) scale(.6) rotate(${dir * 95}deg)`, opacity: 0 },
      ],
      { duration: 680, easing: 'cubic-bezier(.22,1,.36,1)' }
    );
    anim.finished.finally(() => svg.remove());
  }

  let railScrolling = false;
  let lastBgY = NaN;
  const RAIL_VAR_SKINS = new Set(['beach', 'gundam', 'dark', 'original', 'manga']);

  function update() {
    raf = 0;
    const mode = fxMode();
    if (mode === 'off') return;
    const now = performance.now();
    const y = getScrollY();
    const dt = Math.max(8, now - lastT);
    const dy = y - lastY;
    const speed = Math.abs(dy) / (dt / 1000);
    const dir = dy >= 0 ? 1 : -1;
    lastY = y;
    lastT = now;

    const skin = skinId();
    const is3D = document.body.classList.contains('theme-3d-active');
    const isCompact = window.innerWidth <= 767;
    const factor = mode === 'subtle' ? 0.08 : 0.15;

    if (texEl && !is3D && !isCompact) {
      const py = -(y * factor);
      if (Number.isNaN(lastBgY) || Math.abs(py - lastBgY) >= 2.0) {
        lastBgY = py;
        const px = skin === 'beach' ? -(y * factor * 0.65) : 0;
        texEl.style.backgroundPosition = `${px.toFixed(0)}px ${py.toFixed(0)}px`;
      }
    }

    if (scrollMetricsDirty) {
      cachedMaxScroll = getMaxScroll();
      cachedTrackH = Math.max(40, (track?.clientHeight || 200) - 36);
      scrollMetricsDirty = false;
    }
    const prog = Math.max(0, Math.min(1, y / cachedMaxScroll));
    pip.style.transform = `translate3d(0, ${(prog * cachedTrackH).toFixed(1)}px, 0)`;

    if (RAIL_VAR_SKINS.has(skin)) {
      const energy = Math.min(1, speed / 1200);
      const fast = speed > 650 ? Math.min(0.88, (speed - 500) / 1300) : 0;
      rail.style.setProperty('--scroll-shift-y', `${-(y * 0.35).toFixed(0)}px`);
      rail.style.setProperty('--scroll-shift-x', `${(y * 0.25).toFixed(0)}px`);
      rail.style.setProperty('--scroll-energy', String((0.35 + energy * 0.65).toFixed(2)));
      rail.style.setProperty('--scroll-fast', String(fast.toFixed(2)));
    }

    if (!railScrolling) {
      railScrolling = true;
      rail.classList.add('is-scrolling');
    }
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      railScrolling = false;
      rail.classList.remove('is-scrolling');
      scrollMetricsDirty = true;
    }, 280);

    if (speed > 240 && !isCompact && !is3D) spawnMarginMote(skin, dir);
  }

  const onScroll = () => {
    if (!raf) raf = requestAnimationFrame(update);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  scrollContainer?.addEventListener('scroll', onScroll, { passive: true });
}

/* 24 Real Astronomical Constellations distributed across a 3-viewport vertical celestial vault (SKY_PAGES = 3.0).
 * Scrolling the page glides Dark's sky in multi-layer parallax, revealing new constellations below the fold! */
// Spectral classes: 0=O/B blue-white, 1=A/F white, 2=G cream, 3=K/M amber-red supergiant
const DARK_SKY_PAGES = 3.0;
const CONSTELLATIONS = [
  // --- Band 0 (y = 0.06..0.92 — top of page) ---
  // 0. Orion (Betelgeuse[red], Bellatrix, Mintaka-Alnilam-Alnitak belt, Saiph, Rigel[blue])
  { name: 'Orion', pts: [[0.085,0.14,2.2,3],[0.155,0.155,1.8,0],[0.105,0.235,1.7,0],[0.123,0.242,1.8,0],[0.141,0.250,1.8,0],[0.092,0.345,1.6,0],[0.165,0.330,2.3,0],[0.118,0.105,1.2,1]], edges: [[7,0],[7,1],[0,1],[0,2],[1,4],[2,3],[3,4],[2,5],[4,6],[5,6]] },
  // 1. Cassiopeia (iconic W)
  { name: 'Cassiopeia', pts: [[0.245,0.11,1.7,1],[0.285,0.175,1.9,2],[0.325,0.145,1.8,0],[0.365,0.205,1.7,1],[0.410,0.150,1.6,0]], edges: [[0,1],[1,2],[2,3],[3,4]] },
  // 2. Ursa Major (Big Dipper)
  { name: 'Ursa Major', pts: [[0.465,0.165,1.8,0],[0.505,0.140,1.8,1],[0.545,0.152,1.9,1],[0.585,0.185,1.6,1],[0.640,0.178,1.9,2],[0.635,0.242,1.8,1],[0.580,0.240,1.7,1]], edges: [[0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[6,3]] },
  // 3. Cygnus (Northern Cross — Deneb, Sadr, wings, Albireo)
  { name: 'Cygnus', pts: [[0.725,0.105,2.2,1],[0.765,0.180,1.9,2],[0.815,0.265,1.7,3],[0.700,0.225,1.6,2],[0.830,0.145,1.6,0]], edges: [[0,1],[1,2],[3,1],[1,4]] },
  // 4. Lyra (Vega + parallelogram)
  { name: 'Lyra', pts: [[0.895,0.125,2.3,0],[0.922,0.175,1.5,1],[0.900,0.235,1.6,0],[0.946,0.225,1.5,1],[0.930,0.280,1.6,0]], edges: [[0,1],[1,2],[1,3],[2,4],[3,4]] },
  // 5. Taurus (Aldebaran[red] + Hyades V + horns)
  { name: 'Taurus', pts: [[0.065,0.475,2.1,3],[0.095,0.495,1.5,2],[0.120,0.515,1.5,1],[0.095,0.535,1.4,1],[0.068,0.548,1.5,2],[0.172,0.455,1.9,0],[0.178,0.535,1.6,0]], edges: [[0,1],[1,2],[2,3],[3,4],[0,5],[2,6]] },
  // 6. Gemini (Castor & Pollux twins)
  { name: 'Gemini', pts: [[0.255,0.445,2.0,1],[0.295,0.465,2.1,3],[0.235,0.525,1.5,2],[0.275,0.545,1.5,1],[0.220,0.610,1.5,3],[0.265,0.625,1.8,1],[0.305,0.595,1.4,2]], edges: [[0,1],[0,2],[2,4],[1,3],[3,5],[3,6]] },
  // 7. Leo (The Sickle + Regulus + Denebola)
  { name: 'Leo', pts: [[0.385,0.635,2.1,0],[0.380,0.575,1.5,1],[0.405,0.535,1.9,2],[0.440,0.522,1.5,1],[0.458,0.555,1.5,2],[0.495,0.585,1.7,1],[0.488,0.640,1.5,1],[0.555,0.615,2.0,1]], edges: [[0,1],[1,2],[2,3],[3,4],[2,5],[5,7],[7,6],[6,0],[5,6]] },
  // 8. Draco (Winding dragon head & tail)
  { name: 'Draco', pts: [[0.615,0.485,1.8,3],[0.647,0.475,1.6,2],[0.657,0.510,1.4,1],[0.623,0.520,1.4,1],[0.670,0.570,1.5,2],[0.630,0.625,1.6,1],[0.685,0.665,1.5,0]], edges: [[0,1],[1,2],[2,3],[3,0],[2,4],[4,5],[5,6]] },
  // 9. Aquila (Altair + soaring wings)
  { name: 'Aquila', pts: [[0.825,0.565,2.2,1],[0.805,0.535,1.6,3],[0.847,0.595,1.5,2],[0.770,0.585,1.5,0],[0.885,0.535,1.5,1],[0.810,0.665,1.5,0]], edges: [[1,0],[0,2],[3,0],[0,4],[0,5]] },

  // --- Band 1 (y = 0.88..1.92 — revealed as you scroll down!) ---
  // 10. Scorpius (Antares[red] + iconic curved stinger tail)
  { name: 'Scorpius', pts: [[0.095,0.880,1.6,0],[0.082,0.920,1.6,0],[0.098,0.958,1.5,0],[0.135,0.930,2.3,3],[0.165,0.970,1.6,2],[0.185,1.025,1.6,2],[0.225,1.065,1.7,2],[0.270,1.055,1.7,1],[0.285,1.010,1.9,0],[0.262,0.998,1.6,0]], edges: [[0,3],[1,3],[2,3],[3,4],[4,5],[5,6],[6,7],[7,8],[8,9]] },
  // 11. Bootes (Arcturus[amber] kite)
  { name: 'Bootes', pts: [[0.405,1.095,2.3,3],[0.365,1.025,1.5,2],[0.382,0.955,1.6,1],[0.435,0.930,1.6,2],[0.465,0.995,1.8,2],[0.445,1.075,1.5,1]], edges: [[0,1],[1,2],[2,3],[3,4],[4,0],[0,5]] },
  // 12. Corona Borealis (Northern Crown arc — Alphecca)
  { name: 'Corona Borealis', pts: [[0.545,0.985,1.4,1],[0.570,1.025,1.5,1],[0.608,1.040,2.0,0],[0.646,1.028,1.5,1],[0.672,0.992,1.4,2],[0.682,0.952,1.3,1]], edges: [[0,1],[1,2],[2,3],[3,4],[4,5]] },
  // 13. Pegasus (Great Square + Enif)
  { name: 'Pegasus', pts: [[0.765,0.965,1.9,3],[0.865,0.960,1.9,0],[0.872,1.075,1.8,0],[0.772,1.080,1.8,0],[0.935,1.005,1.9,3],[0.720,0.920,1.5,1]], edges: [[0,1],[1,2],[2,3],[3,0],[1,4],[0,5]] },
  // 14. Canis Major (Sirius — brightest star in the night sky!)
  { name: 'Canis Major', pts: [[0.145,1.310,2.4,0],[0.095,1.345,1.7,0],[0.165,1.390,1.6,1],[0.148,1.475,1.9,0],[0.195,1.490,1.8,0],[0.228,1.445,1.7,2],[0.120,1.460,1.5,0]], edges: [[1,0],[0,2],[2,3],[3,4],[4,5],[2,5],[3,6]] },
  // 15. Perseus (Mirfak & Algol hero arc)
  { name: 'Perseus', pts: [[0.335,1.295,2.0,2],[0.305,1.245,1.5,1],[0.370,1.355,1.6,0],[0.415,1.390,1.5,0],[0.320,1.375,2.1,0],[0.285,1.430,1.5,1],[0.355,1.455,1.6,0]], edges: [[1,0],[0,2],[2,3],[0,4],[4,5],[4,6]] },
  // 16. Andromeda (Chained Maiden dual stream)
  { name: 'Andromeda', pts: [[0.530,1.280,2.0,0],[0.585,1.320,1.9,3],[0.640,1.365,2.0,3],[0.695,1.395,1.6,1],[0.570,1.255,1.5,1],[0.625,1.285,1.5,2]], edges: [[0,1],[1,2],[2,3],[0,4],[4,5],[1,5]] },
  // 17. Auriga (Capella pentagon)
  { name: 'Auriga', pts: [[0.815,1.260,2.3,2],[0.880,1.285,1.9,1],[0.910,1.365,1.7,0],[0.855,1.445,1.8,0],[0.785,1.380,1.7,3]], edges: [[0,1],[1,2],[2,3],[3,4],[4,0]] },

  // --- Band 2 (y = 1.62..2.85 — revealed deeper on long multi-track pages!) ---
  // 18. Sagittarius (The iconic Teapot)
  { name: 'Sagittarius', pts: [[0.105,1.690,1.7,2],[0.155,1.655,1.8,1],[0.205,1.695,1.9,0],[0.195,1.775,2.0,0],[0.130,1.775,1.8,2],[0.075,1.735,1.6,3],[0.255,1.725,1.7,1],[0.245,1.790,1.6,0]], edges: [[0,1],[1,2],[2,3],[3,4],[4,0],[0,5],[5,4],[2,6],[6,7],[7,3]] },
  // 19. Virgo (Spica diamond + arms)
  { name: 'Virgo', pts: [[0.355,1.775,2.3,0],[0.380,1.705,1.6,1],[0.435,1.675,1.8,2],[0.475,1.730,1.7,1],[0.425,1.795,1.6,2],[0.335,1.655,1.5,1],[0.525,1.685,1.6,3]], edges: [[0,1],[1,2],[2,3],[3,4],[4,0],[1,5],[3,6]] },
  // 20. Crux (Southern Cross — Acrux, Mimosa, Gacrux)
  { name: 'Crux', pts: [[0.640,1.665,2.0,3],[0.648,1.805,2.3,0],[0.595,1.725,1.8,0],[0.695,1.715,2.1,0]], edges: [[0,1],[2,3]] },
  // 21. Centaurus (Alpha & Beta Centauri pointers + arc)
  { name: 'Centaurus', pts: [[0.805,1.795,2.4,2],[0.855,1.770,2.2,0],[0.825,1.690,1.7,0],[0.885,1.665,1.8,1],[0.925,1.715,1.7,0],[0.775,1.655,1.6,1]], edges: [[0,1],[1,2],[2,3],[3,4],[2,5]] },
  // 22. Ophiuchus (Serpent Bearer pentagon)
  { name: 'Ophiuchus', pts: [[0.235,2.225,2.1,1],[0.170,2.305,1.7,3],[0.295,2.310,1.8,2],[0.185,2.435,1.8,0],[0.280,2.440,1.7,1],[0.125,2.355,1.5,2],[0.345,2.360,1.5,0]], edges: [[0,1],[0,2],[1,3],[2,4],[3,4],[1,5],[2,6]] },
  // 23. Aries (Hamal & Sheratan curved ram's horn + Triangulum companion)
  { name: 'Aries', pts: [[0.645,2.285,2.1,3],[0.705,2.310,1.8,1],[0.745,2.355,1.6,0],[0.765,2.405,1.5,1],[0.585,2.365,1.7,2],[0.555,2.425,1.6,0],[0.625,2.430,1.5,1]], edges: [[0,1],[1,2],[2,3],[4,5],[5,6],[6,4]] },
];

/* GPU-Accelerated Multi-Theme WebGL GLSL Engine (#abgStarfieldGL, z-index: -1)
 *   - Program 1 (Dark): 920+ dazzling astrophotography stars + cosmic nebula + 14 real constellations
 *   - Program 2 (Physical Ping-Pong FBO Fluid/Stain Solver — Pastel Watercolor Bleed, Ice Cream Gravity Drips,
 *     Manga Volume-Proportional Sumi-e Capillary Bleed): REAL pixel-level GPU diffusion & viscous dripping
 *     with zero circular spotlights!
 *   - Program 3 (Pure Physical Atmospheric Shaders — Zero Superfluous Spotlights):
 *       0: Dark      — cosmic Milky Way + sapphire/amethyst/rose-gold emission nebula
 *       1: Synthwave — horizontal CRT rolling phosphor static + V-sync band UNDER screen-locked scanlines
 *       2: Beach     — calm, realistic shallow-water shoreline tide + wet sand + lacy sea-foam
 *       3: Original   — Outlaw Star crisp hexagonal Leyline harmonic wave pulses
 *       5: AriZona    — reactive cylindrical brushed-aluminum can sheen rolling & tilting with cursor motion!
 *       6: Tuxedo     — ultra-subtle tailored silk-cloth drape wave & fine twill weave + rotating champagne-gold sheen!
 *       7: Pistachio  — calm whole-wall wind-drifting komorebi canopy shadows parting around cursor breeze
 *      11: HelloKitty — 3D plush tufted blush quilt physically depressed & pinched under cursor weight!
 *      12: Spider     — GPU-powered sunlit Manhattan skyscraper glass curtain-wall facade with cursor specular glint!
 */
const GPU_FBO_MODES = { pastel: 1, iceCream: 2, manga: 3 };
const GPU_QUAD_MODES = { synthwave: 1, beach: 2, original: 3, arizonaTea: 5, tuxedo: 6, default: 7, helloKitty: 11, spiderMan: 12 };

function createStarfieldGL(onRestored = null) {
  const vp = getViewportGL();
  if (!vp || vp.isSoftwareGL) return null;
  const glCanvas = vp.canvas;
  const gl = vp.gl;

  function compile(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.warn('interactionFx WebGL shader compile error:', gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }
  function makeProg(vsSrc, fsSrc) {
    const vs = compile(gl.VERTEX_SHADER, vsSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return null;
    const p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      console.warn('interactionFx WebGL program link error:', gl.getProgramInfoLog(p));
      gl.deleteProgram(p);
      return null;
    }
    return p;
  }

  // --- Program 1: Brilliant 1,400+ Depth-Parallax Astrophotography Starfield (Dark) ---
  const starProg = makeProg(
    `
    attribute vec2 aPos;
    attribute float aMag;
    attribute vec3 aCol;
    attribute float aPhase;
    attribute float aConst;
    uniform float uTime;
    uniform vec2 uRes;
    uniform vec2 uMouse;
    uniform float uCursorFade;
    uniform float uScroll;
    uniform float uGlow[24];
    uniform float uDpr;
    varying vec3 vCol;
    varying float vAlpha;
    varying float vSpike;
    void main() {
      // Multi-layer depth parallax: distant dim stars drift slowly, foreground constellations glide faster & reveal new asterisms!
      float pFactor = aConst >= 0.0 ? 0.52 : (aMag > 1.45 ? 0.42 : aMag > 1.0 ? 0.32 : 0.22);
      float sy = mod(aPos.y - uScroll * pFactor, 3.0);
      if (sy < 0.0) sy += 3.0;
      if (sy > 1.12) {
        gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
        gl_PointSize = 0.0;
        vCol = vec3(0.0);
        vAlpha = 0.0;
        vSpike = 0.0;
        return;
      }
      vec2 clip = vec2(aPos.x * 2.0 - 1.0, 1.0 - sy * 2.0);
      gl_Position = vec4(clip, 0.0, 1.0);
      float cGlow = 0.0;
      if (aConst >= 0.0) {
        int idx = int(aConst + 0.5);
        for (int i = 0; i < 24; i++) {
          if (i == idx) cGlow = uGlow[i];
        }
      }
      vec2 px = vec2(aPos.x * uRes.x, sy * uRes.y);
      float md = length(px - uMouse);
      float nearM = smoothstep(260.0, 0.0, md) * uCursorFade;
      float tw = 0.80 + 0.20 * sin(uTime * (1.4 + fract(aPhase) * 3.1) + aPhase * 6.2831);
      float baseSz = aMag * (1.18 + cGlow * 1.15 + nearM * 0.34) * uDpr;
      gl_PointSize = clamp(baseSz * 4.9, 3.0, 44.0);
      vCol = mix(aCol, vec3(0.68, 0.90, 1.0), cGlow * 0.28);
      float edgeFade = smoothstep(1.10, 0.96, sy);
      float baseAlpha = aConst >= 0.0 ? (0.76 + cGlow * 0.24) : (0.54 + aMag * 0.42 + nearM * 0.24);
      vAlpha = clamp(baseAlpha * tw * edgeFade, 0.0, 1.0);
      vSpike = clamp((aMag - 1.05) * 0.95 + cGlow * 0.95 + nearM * 0.35, 0.0, 1.35);
    }
    `,
    `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    varying vec3 vCol;
    varying float vAlpha;
    varying float vSpike;
    void main() {
      vec2 p = gl_PointCoord - vec2(0.5);
      float d = length(p) * 2.0;
      if (d > 1.0) discard;
      float core = exp(-d * d * 20.0);
      float midHalo = exp(-d * 3.4) * 0.62;
      float outerHalo = exp(-d * 1.9) * 0.20;
      float sx = exp(-abs(p.y) * 30.0 - abs(p.x) * 3.4);
      float sy = exp(-abs(p.x) * 30.0 - abs(p.y) * 3.4);
      float diag = exp(-abs(p.x - p.y) * 32.0 - abs(p.x + p.y) * 6.0)
                 + exp(-abs(p.x + p.y) * 32.0 - abs(p.x - p.y) * 6.0);
      float spikes = ((sx + sy) * 0.56 + diag * 0.16) * vSpike * (1.0 - d);
      // Subtle apochromat telescope chromatic dispersion along bright diffraction spikes
      vec3 spikeTint = vec3(
        1.0 + 0.16 * sin(p.x * 16.0),
        1.0,
        1.0 + 0.18 * cos(p.y * 16.0)
      );
      float lum = clamp(core * 1.28 + midHalo + outerHalo + spikes, 0.0, 1.0) * vAlpha;
      vec3 rgb = mix(vCol * 1.14, vCol * spikeTint * 1.18, clamp(spikes * 0.7, 0.0, 0.75));
      rgb = mix(rgb, vec3(1.0), clamp(core * 0.86, 0.0, 1.0));
      gl_FragColor = vec4(rgb * lum, lum);
    }
    `
  );

  // --- Program 2: Pure Physical Atmospheric Shader (Zero Superfluous Spotlights!) ---
  const quadProg = makeProg(
    `
    attribute vec2 aQuad;
    varying vec2 vUv;
    void main() {
      vUv = aQuad * 0.5 + 0.5;
      gl_Position = vec4(aQuad, 0.0, 1.0);
    }
    `,
    `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    varying vec2 vUv;
    uniform float uTime;
    uniform vec2 uRes;
    uniform vec2 uMouse;
    uniform float uFade;
    uniform int uMode;
    uniform vec4 uTide;
    uniform float uAngle;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }
    float vnoise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
        f.y
      );
    }
    float fbm(vec2 p) {
      float v = 0.0, a = 0.5;
      for (int i = 0; i < 3; i++) { v += a * vnoise(p); p *= 2.03; a *= 0.5; }
      return v;
    }

    void main() {
      vec2 px = vec2(vUv.x * uRes.x, (1.0 - vUv.y) * uRes.y);
      float dist = length(px - uMouse);
      float tWrap = mod(uTime, 120.0);

      if (uMode == 0) {
        // Dark: parallax-scrolling Milky Way emission nebula carved by dark Bok-globule dust rifts (uTide.x = scrollNorm)
        float sc = uTide.x * 0.14;
        vec2 nebUv = vec2(vUv.x, vUv.y - sc);
        float mwPhase = sin((nebUv.y * 0.85 - vUv.x * 0.68 - 0.10) * 3.14159265);
        float band = exp(-mwPhase * mwPhase * 4.6);
        float n1 = fbm(nebUv * 4.4 + vec2(0.3, -0.2));
        float n2 = fbm(nebUv * 7.6 + vec2(-1.4, 0.9));
        // Dark interstellar dust lane bisecting the Milky Way core for true astrophotography depth
        float riftPhase = sin((nebUv.y * 0.85 - vUv.x * 0.68 - 0.105 + (n1 - 0.5) * 0.09) * 3.14159265);
        float riftBand = exp(-riftPhase * riftPhase * 42.0);
        float dustAbsorb = 1.0 - riftBand * smoothstep(0.36, 0.74, n2) * 0.62;
        float lum = (band * n1 * 0.30 + n2 * band * 0.09) * dustAbsorb * uFade;
        vec3 col = mix(vec3(0.13, 0.28, 0.64), vec3(0.46, 0.22, 0.68), n2);
        col = mix(col, vec3(0.90, 0.44, 0.58), smoothstep(0.56, 0.86, n1 * n2 * 1.95) * 0.46);
        col = mix(col, vec3(0.74, 0.90, 1.0), smoothstep(0.70, 0.95, band * n1) * 0.22);
        gl_FragColor = vec4(col * lum, lum);
        return;
      }

      if (uMode == 2) {
        // Beach: CALM realistic shallow-water shoreline physics + slowly drying wet sand + lacy foam
        float tideLvl = uTide.x;
        float wetLvl = uTide.y;
        float tideVel = uTide.z;
        float swSeed = uTide.w;
        if (tideLvl < 0.004 && wetLvl < 0.004) discard;

        float h = vUv.y;
        float xNorm = vUv.x;
        float mX = clamp(uMouse.x / max(1.0, uRes.x), 0.0, 1.0);
        float tongue = exp(-pow((xNorm - mX) * 2.6, 2.0)) * 0.065 * tideLvl;

        // Gentle, serene, randomized scalloped shoreline
        float wave1 = sin(xNorm * 4.6 + swSeed * 1.7 + tWrap * 0.22) * 0.028;
        float wave2 = sin(xNorm * 9.8 - swSeed * 2.7 - tWrap * 0.34) * 0.013;
        float wave3 = (fbm(vec2(xNorm * 3.8 + swSeed, tWrap * 0.08 + swSeed * 0.37)) - 0.5) * 0.075;
        float shoreH = clamp(tideLvl + tongue + wave1 + wave2 + wave3, 0.0, 0.56);
        float wetH = clamp(wetLvl + tongue * 0.85 + wave1 * 0.8 + wave3 * 0.85, 0.0, 0.60);

        float depth = shoreH - h;
        float wetDepth = wetH - h;
        if (wetDepth < -0.02 && depth < -0.02) discard;

        // 1. Damp darkened sand zone left behind by receding tide + iridescent wet-sand specular glaze
        float wetMask = smoothstep(-0.014, 0.030, wetDepth) * smoothstep(0.0, 0.06, wetLvl);
        float sandGrain = vnoise(px * 0.35) * 0.12;
        float wetSheen = smoothstep(0.0, 0.15, wetDepth) * (0.16 + 0.08 * sin(px.x * 0.016 - tWrap * 0.35));
        float wetGlaze = pow(smoothstep(0.0, 0.09, wetDepth) * (0.5 + 0.5 * sin(px.x * 0.022 + tWrap * 0.35)), 2.2) * 0.16;
        vec3 wetSandCol = mix(vec3(0.66, 0.52, 0.32), vec3(0.88, 0.79, 0.62), wetSheen + wetGlaze + sandGrain);
        float wetAlpha = wetMask * (0.29 + wetGlaze * 0.40);

        // 2. Calm translucent shallow ocean water + organic shore-parallel sunlit wave ribbons (zero grid lines!)
        float waterMask = smoothstep(-0.004, 0.012, depth);
        float shallowT = clamp(depth * 3.2, 0.0, 1.0);
        vec2 wUv = vec2(px.x * 0.013 + swSeed, px.y * 0.020 - tWrap * 0.30);
        float rip1 = fbm(wUv + vec2(0.0, tWrap * 0.14));
        float rip2 = fbm(vec2(px.x * 0.022 - swSeed * 0.7 + rip1 * 1.4, px.y * 0.046 - tWrap * 0.42 + rip1 * 1.8));
        // Soft, irregular ocean swash sunlight ribbons stretched gently parallel to the shoreline
        float shoreWave = smoothstep(0.54, 0.86, rip1 * 0.55 + rip2 * 0.65) * (1.0 - shallowT * 0.35);
        float sunGlint = pow(clamp(rip1 * rip2 * 1.45, 0.0, 1.0), 3.6) * (0.38 + 0.45 * shallowT);

        vec3 swashCol = vec3(0.64, 0.93, 0.91);
        vec3 midCol   = vec3(0.18, 0.74, 0.76);
        vec3 deepCol  = vec3(0.07, 0.46, 0.58);
        vec3 waterCol = mix(swashCol, midCol, smoothstep(0.0, 0.48, shallowT));
        waterCol = mix(waterCol, deepCol, smoothstep(0.42, 1.0, shallowT));
        waterCol += vec3(0.86, 0.98, 0.95) * shoreWave * 0.16;
        waterCol += vec3(1.0, 0.97, 0.84) * sunGlint * 0.44;
        float waterAlpha = waterMask * mix(0.24, 0.68, pow(shallowT, 0.75));

        // 3. Soft lacy sea-foam swash crest
        float foamNoise = fbm(vec2(px.x * 0.04 + swSeed * 3.1, (h - shoreH) * 28.0 - tWrap * 0.22));
        float fineCells = vnoise(vec2(px.x * 0.13, px.y * 0.13 - tWrap * 0.35));
        float surgeBoost = clamp(0.62 + tideVel * 2.0, 0.35, 1.2);
        float leadBand = exp(-pow(depth / (0.018 * surgeBoost), 2.0)) * waterMask;
        float trailVeins = smoothstep(0.58, 0.85, foamNoise * 0.75 + fineCells * 0.35)
                         * exp(-max(0.0, depth) * 9.0) * waterMask;
        float foam = clamp(leadBand * (0.48 + foamNoise * 0.78) + trailVeins * 0.62, 0.0, 1.0);
        vec3 foamCol = vec3(0.97, 0.99, 1.0);

        vec3 rgb = mix(wetSandCol, waterCol, waterMask);
        float alpha = max(wetAlpha, waterAlpha);
        rgb = mix(rgb, foamCol, foam * 0.82);
        alpha = clamp(max(alpha, foam * 0.80), 0.0, 0.88);
        gl_FragColor = vec4(rgb * alpha, alpha);
        return;
      }

      if (uMode == 7) {
        // Pistachio: two-depth parallax wind-drifting botanical komorebi dapples with warm golden-hour rim dispersion!
        float sway = sin(tWrap * 0.28) * 0.35;
        vec2 breeze = (px - uMouse) / max(140.0, dist + 90.0) * smoothstep(340.0, 0.0, dist) * 0.42 * uFade;
        float nBg = fbm(px * 0.0072 + vec2(sway * 0.6, -tWrap * 0.03) - breeze * 0.5);
        float nFg = fbm(px * 0.0155 + vec2(-tWrap * 0.032 + sway * 0.25, cos(tWrap * 0.32) * 0.3) - breeze * 0.85);
        float dapple = smoothstep(0.44, 0.76, nBg * 0.58 + nFg * 0.50);
        float sunRim = smoothstep(0.48, 0.62, nFg) * (1.0 - smoothstep(0.64, 0.82, nFg)) * dapple;
        vec3 col = mix(vec3(0.44, 0.78, 0.44), vec3(1.0, 0.96, 0.76), dapple);
        col = mix(col, vec3(1.0, 0.84, 0.44), sunRim * 0.48);
        float a = dapple * (0.10 + 0.09 * uFade) + sunRim * 0.05;
        if (a < 0.004) discard;
        gl_FragColor = vec4(col * a, a);
        return;
      }

      if (uMode == 5) {
        // AriZona: reactive cylindrical brushed-aluminum can sheen + micro-brushed anisotropy & holographic foil edge!
        // uTide = (sheenPosX 0..1, tiltSlope, reactivity 0..1, shimmerPhase)
        float posX = uTide.x;
        float slope = uTide.y;
        float react = uTide.z;
        float phase = uTide.w;
        float microGrain = 0.86 + 0.14 * hash(vec2(floor(px.x * 0.6), floor(px.y * 0.08)));
        float brush = (0.86 + 0.14 * vnoise(vec2(px.x * 0.024, px.y * 1.1))) * microGrain;
        // Primary tall cylindrical reflection band + tight anisotropic specular core + dual rim highlights
        float coord = vUv.x + (vUv.y - 0.5) * slope;
        float band1 = exp(-pow((coord - posX) * (5.2 - react * 1.4), 2.0));
        float specCore = exp(-pow((coord - posX) * 16.0, 2.0)) * (0.55 + react * 0.45);
        float band2 = exp(-pow((coord - (posX + 0.26)) * 8.5, 2.0)) * 0.54;
        float band3 = exp(-pow((coord - (posX - 0.22)) * 9.5, 2.0)) * 0.46;
        float sheen = clamp(band1 + band2 + band3, 0.0, 1.0);
        // Grazing-angle holographic foil spectrum: sakura-pink <-> champagne-gold <-> seafoam turquoise
        float irid = sin((coord * 4.8 + phase + vUv.y * 0.45) * 2.2) * 0.5 + 0.5;
        vec3 col = mix(vec3(1.0, 0.50, 0.74), vec3(0.28, 0.84, 0.76), irid);
        col = mix(col, vec3(0.99, 0.84, 0.42), pow(band1, 2.0) * (0.38 + react * 0.36));
        col = mix(col, vec3(1.0, 0.99, 0.99), clamp(specCore * 0.72, 0.0, 0.85));
        float a = sheen * (0.14 + react * 0.24) * brush * smoothstep(0.0, 1.0, uFade);
        if (a < 0.004) discard;
        gl_FragColor = vec4(col * a, a);
        return;
      }

      if (uMode == 11) {
        // Hello Kitty: SINGLE-LAYER full-opaque puffy 3D diagonal blush-pink quilted satin sheet
        // that physically depresses, bows inward & puffs around its rim under cursor weight!
        // (Zero double-mesh ghosting because #surface-texture hides while this shader owns the quilt!)
        vec2 qPos = uTide.xy;
        float depth = uTide.z;
        float rad = max(56.0, uTide.w);
        vec2 dv = px - qPos;
        float d2 = dot(dv, dv);
        float inv2R2 = 1.0 / (2.0 * rad * rad);
        float gauss = exp(-d2 * inv2R2);
        // Deep plush memory-foam cushion depression + soft displaced outer puff rim
        float dent = gauss * depth;
        float bulge = exp(-pow((length(dv) - rad * 1.44) / (rad * 0.56), 2.0)) * depth * 0.22;

        // Physically pull the entire quilted satin mesh inward into the depression bowl!
        vec2 dir = dv / max(1.0, length(dv));
        vec2 wpx = px + dir * dent * 24.0;

        // 64.0px diagonal diamond quilt lattice (puffy pillows + stitched seams + tufted dimples)
        vec2 rot = vec2(wpx.x + wpx.y, wpx.x - wpx.y) / 64.0;
        vec2 f = fract(rot) - 0.5;
        vec2 af = abs(f);
        float pillow = max(0.0, (0.5 - af.x) * (0.5 - af.y) * 4.0);
        pillow = pow(pillow, 0.50);
        float crease = smoothstep(0.34, 0.495, max(af.x, af.y));
        float seam = smoothstep(0.460, 0.496, max(af.x, af.y));
        float stitchDash = step(0.45, fract((af.x > af.y ? f.y : f.x) * 12.0));
        float tuft = smoothstep(0.17, 0.0, length(af - vec2(0.5)));

        // Subtle silky satin weave micro-luster
        float satin = 0.5 + 0.5 * sin(wpx.x * 1.57) * cos(wpx.y * 1.57);

        // 3D analytical normal combining plump convex pillow domes + real concave cursor weight bowl
        vec2 qGrad = vec2(sign(f.x) * (0.5 - af.y), sign(f.y) * (0.5 - af.x)) * 1.25;
        vec2 qGradScreen = vec2(qGrad.x + qGrad.y, qGrad.x - qGrad.y) * 0.7071;
        vec2 dentGrad = -dv * (2.0 * inv2R2) * dent * 210.0;
        vec3 N = normalize(vec3(qGradScreen.x + dentGrad.x, qGradScreen.y + dentGrad.y, 0.88));
        vec3 L = normalize(vec3(-0.52, -0.62, 0.84));
        float diff = dot(N, L);
        float spec = pow(max(0.0, dot(reflect(-L, N), vec3(0.0, 0.0, 1.0))), 14.0);
        float fresnel = pow(clamp(1.0 - N.z, 0.0, 1.0), 2.1) * (0.34 + dent * 0.48);

        // Rich, warm, unmistakable Hello Kitty blush-pink plush satin palette!
        float ao = 1.0 - dent * 0.22 - crease * 0.08 - seam * 0.11 - tuft * 0.18 + bulge * 0.16;
        vec3 shadeCol = vec3(0.91, 0.56, 0.72); // rosy berry-blush crease shadow
        vec3 midCol   = vec3(1.00, 0.84, 0.91); // luscious Hello Kitty blush pink!
        vec3 hiCol    = vec3(1.00, 0.96, 0.98); // plump pearlescent blush-silk puff!

        vec3 col = mix(shadeCol, midCol, clamp(0.54 + diff * 0.44 + pillow * 0.14, 0.0, 1.0));
        col = mix(col, hiCol, clamp(spec * 0.52 + fresnel * 0.26 + bulge * 0.34 + satin * 0.03, 0.0, 1.0));
        col *= clamp(ao, 0.74, 1.06);
        col = mix(col, vec3(0.93, 0.44, 0.65), seam * stitchDash * 0.42);
        // Tiny pearl-pink button sheen right at the center of each quilted tuft dimple
        float tuftPearl = smoothstep(0.055, 0.0, length(af - vec2(0.5)));
        col = mix(col, vec3(1.0, 0.94, 0.97), tuftPearl * 0.55);

        float alpha = smoothstep(0.0, 1.0, uFade);
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col * alpha, alpha);
        return;
      }

      if (uMode == 1) {
        // Synthwave: GPU CRT rolling static + pixel-distorting VHS/degauss radial shockwave (uTide = pulseX, pulseY, pulseR, pulseLife)
        // Shockwave physically tears scanlines, quantizes 6px pixel blocks, splits RGB channels & throws off the rolling static!
        float pLife = uTide.w;
        if (uFade < 0.005 && pLife < 0.005) discard;

        float pEnter = smoothstep(0.0, 0.14, 1.0 - pLife);
        float pAmp = pEnter * pLife * pLife;
        vec2 pv = px - uTide.xy;
        float pr = length(pv);
        float ringDist = pr - uTide.z;
        float ringBand = pAmp > 0.002 ? exp(-ringDist * ringDist / (2.0 * 24.0 * 24.0)) * pAmp : 0.0;
        float innerEcho = pAmp > 0.002 ? exp(-pow(ringDist + 26.0, 2.0) / (2.0 * 14.0 * 14.0)) * pAmp * 0.55 : 0.0;
        float wakeBand = pAmp > 0.002 ? smoothstep(uTide.z + 24.0, max(1.0, uTide.z - 68.0), pr) * smoothstep(0.0, 18.0, pr) * pAmp * 0.42 : 0.0;
        float shock = clamp(ringBand + innerEcho * 0.7 + wakeBand * 0.5, 0.0, 1.0);

        // Quantized pixel-block glitch + horizontal VHS scanline tear + radial CRT degauss warp!
        float glitchT = floor(tWrap * 28.0);
        vec2 blkId = floor(px / vec2(10.0, 4.0));
        float blkRnd = hash(blkId + glitchT * 1.37) - 0.5;
        float rowRnd = hash(vec2(floor(px.y * 0.25), glitchT * 2.13)) - 0.5;
        float tearX = (rowRnd * 48.0 + blkRnd * 30.0) * (ringBand + innerEcho * 0.55);
        vec2 pDir = pv / max(1.0, pr);
        vec2 degauss = pDir * (ringBand * 20.0 * sin(ringDist * 0.22));
        vec2 qPx = mix(px, floor(px / 6.0) * 6.0 + 3.0, clamp(ringBand * 1.35 + innerEcho * 0.5, 0.0, 0.92));
        vec2 dPx = qPx + vec2(tearX, blkRnd * 11.0 * ringBand) + degauss;

        // Evaluate the rolling CRT scan wave at the DISTORTED coordinates dPx so the pulse visibly throws it off!
        float openY = mix(18.0, 145.0, smoothstep(0.0, 1.0, uFade));
        float openX = mix(120.0, 390.0, smoothstep(0.0, 0.85, uFade));
        vec2 dBand = vec2((dPx.x - uMouse.x) / openX, (dPx.y - uMouse.y) / openY);
        float bandPool = smoothstep(1.0, 0.0, length(dBand)) * smoothstep(0.0, 0.9, uFade);
        if (bandPool < 0.004 && shock < 0.004) discard;

        float rollY = dPx.y - tWrap * 86.0 - ringBand * 24.0;
        float syncDist = abs(mod(rollY, 152.0) - 76.0);
        float syncBar = smoothstep(26.0, 0.0, syncDist);
        float jitterX = syncBar * (hash(vec2(floor(dPx.y * 0.5), floor(tWrap * 30.0))) - 0.5) * 16.0;
        float gx = dPx.x + jitterX;
        float frameT = floor(tWrap * 24.0);

        // Chromatic RGB channel separation widens violently along the pixel-glitch shockwave!
        float rgbSep = 2.2 + ringBand * 11.0;
        float sR = smoothstep(0.50, 0.96, hash(floor(vec2((gx - rgbSep) * 0.48, rollY * 0.5)) + frameT));
        float sG = smoothstep(0.50, 0.96, hash(floor(vec2(gx * 0.48, rollY * 0.5)) + frameT + 7.0));
        float sB = smoothstep(0.50, 0.96, hash(floor(vec2((gx + rgbSep) * 0.48, rollY * 0.5)) + frameT + 19.0));
        vec3 snow = vec3(sR, sG * 0.85, sB * 1.1) * vec3(1.0, 0.30, 0.82)
                  + vec3(0.16, 0.98, 1.0) * (sG * 0.65 + syncBar * 0.55);

        // Chromatic-split pixel-glitch shockwave wavefront (cyan core + magenta/gold pixel tears!)
        float blkSpark = step(0.32, hash(floor(dPx / vec2(8.0, 4.0)) + glitchT * 3.1));
        float ringR = exp(-pow(pr - (uTide.z + 5.5), 2.0) / (2.0 * 9.0 * 9.0)) * pAmp;
        float ringC = exp(-pow(pr - uTide.z, 2.0) / (2.0 * 7.5 * 7.5)) * pAmp;
        float ringY = exp(-pow(pr - max(0.0, uTide.z - 8.5), 2.0) / (2.0 * 8.0 * 8.0)) * pAmp;
        vec3 pulseCol = vec3(1.0, 0.08, 0.62) * ringR * (0.72 + 0.55 * blkSpark)
                      + vec3(0.16, 0.99, 1.0) * ringC * (0.88 + 0.42 * blkSpark)
                      + vec3(1.0, 0.88, 0.40) * (ringY * 0.52 + innerEcho * 0.32 * blkSpark);

        // Screen-locked 4px CRT scanlines + subtle RGB phosphor aperture grille sit OVER the distorted signal
        float scan = smoothstep(0.30, 0.66, fract(px.y * 0.25));
        float underScan = mix(0.14, 1.0, scan);
        float grille = 0.92 + 0.08 * sin(px.x * 2.0944); // subtle 3px Trinitron phosphor pitch

        float baseA = bandPool * (0.20 + (sR + sG + sB) * 0.25 + syncBar * 0.36);
        float pulseA = clamp(ringBand * (0.48 + 0.42 * blkSpark) + innerEcho * 0.30 + wakeBand * 0.22, 0.0, 0.88);
        vec3 col = (snow * (bandPool + wakeBand * 0.55) + pulseCol) / max(0.001, bandPool + pulseA * 0.85);
        float a = clamp((baseA + pulseA) * underScan * grille, 0.0, 0.92);
        if (a < 0.004) discard;
        gl_FragColor = vec4(col * a, a);
        return;
      }

      if (uFade < 0.005) discard;

      if (uMode == 3) {
        // Original (Outlaw Star): exact flat-top hex lattice (S=34px) matched 1:1 to 2D hexCells
        // Upgraded with prismatic inner bevel + dual-frequency Galactic Leyline harmonic pulse!
        float rad = mix(95.0, 280.0, smoothstep(0.0, 1.0, uFade));
        float pool = smoothstep(rad, 0.0, dist) * smoothstep(0.0, 1.0, uFade);
        if (pool < 0.004) discard;
        float S = 34.0;
        vec2 r = vec2(3.0 * S, 1.7320508 * S);
        vec2 h = r * 0.5;
        vec2 a1 = mod(px + h, r) - h;
        vec2 b1 = mod(px, r) - h;
        vec2 gv = dot(a1, a1) < dot(b1, b1) ? a1 : b1;
        vec2 av = abs(gv);
        float inrad = S * 0.8660254;
        float hexDist = max(av.y, av.x * 0.8660254 + av.y * 0.5);
        float hexEdge = smoothstep(inrad - 1.9, inrad - 0.35, hexDist);
        float innerBevel = smoothstep(inrad - 6.8, inrad - 5.2, hexDist) * (1.0 - smoothstep(inrad - 4.8, inrad - 3.6, hexDist));
        float centerStar = smoothstep(3.8, 0.8, length(gv)) * 0.45;
        float wave1 = pow(0.5 + 0.5 * sin(dist * 0.072 - tWrap * 3.6), 2.4);
        float wave2 = pow(0.5 + 0.5 * sin(dist * 0.036 + tWrap * 2.1), 3.0);
        vec3 col = mix(vec3(0.47, 0.93, 0.84), vec3(1.0, 0.47, 0.34), wave1);
        col = mix(col, vec3(0.98, 0.88, 0.56), innerBevel * wave2 * 0.65 + centerStar * wave1);
        float a = pool * (hexEdge * (0.20 + wave1 * 0.46) + innerBevel * (0.09 + wave2 * 0.20) + centerStar * wave1 * 0.24);
        if (a < 0.004) discard;
        gl_FragColor = vec4(col * a, a);
      } else if (uMode == 6) {
        // Tuxedo: physically coherent 1:1 Savile Row 16px herringbone cloth depression + gather folds.
        // Single unified heightfield h(r) drives BOTH the herringbone warp AND the exact analytical 3D normal dh/dr,
        // with differential studio lighting (dot(N,L) - L.z) so flat cloth stays 100% neutral and every concave wall
        // and circular gather ripple is lit/shadowed in exact physical lockstep!
        // uTide = (posX, posY, depth 0..1, scrollTexOffsetY; <0 when rolled on Randomize for translucent blend)
        vec2 cPos = uTide.xy;
        float depth = uTide.z;
        float scrollRaw = uTide.w;
        bool exactCloth = scrollRaw >= 0.0;
        float scrollOffY = max(0.0, scrollRaw);
        float fade = smoothstep(0.0, 1.0, uFade);
        float eff = depth * fade;
        if (eff < 0.004) discard;

        vec2 dv = px - cPos;
        float r = length(dv);
        float d2 = dot(dv, dv);
        float env = exp(-d2 / (2.0 * 150.0 * 150.0)) * eff;
        if (env < 0.003) discard;

        vec2 dir = dv / max(1.0, r);

        // Unified heightfield components (concave fingertip pit + wide taut slope + stationary circular gather ripples)
        float g1 = exp(-d2 / (2.0 * 50.0 * 50.0));
        float g2 = exp(-d2 / (2.0 * 124.0 * 124.0));
        float foldEnv = exp(-d2 / (2.0 * 138.0 * 138.0)) * smoothstep(18.0, 54.0, r) * eff;
        float kFold = 0.082;
        float foldPh = (r - 18.0) * kFold;
        float sFold = sin(foldPh);
        float cFold = cos(foldPh);

        // Exact analytical radial derivative dh/dr of h(r) = -eff*(g1 + 0.42*g2) + 0.16*foldEnv*sin(foldPh)
        float dhdrPit  = eff * (1.0 * (r / 2500.0) * g1 + 0.42 * (r / 15376.0) * g2);
        float dhdrFold = 0.16 * foldEnv * (kFold * cFold - (r / 19044.0) * sFold);
        float dhdr = (dhdrPit + dhdrFold) * 48.0;

        // Exact texture-space coordinates matched 1:1 to #texBg / tuxedo.png (512x512, 16px herringbone columns)
        // Pinched radially inward into the fingertip pocket & shifted along the exact same gather ripples!
        vec2 pinch = dir * (eff * (g1 * 12.5 + g2 * 4.5) - foldEnv * sFold * 3.8);
        vec2 wpx = vec2(px.x, px.y + scrollOffY) + pinch;

        // Exact 16px Savile Row chevron herringbone weave matching assets/textures/tuxedo.png
        float colIdx = floor(wpx.x / 16.0);
        float flip = mod(colIdx, 2.0) < 0.5 ? 1.0 : -1.0;
        float phase = (wpx.x * flip + wpx.y) * 0.78539816; // 2*PI / 8.0
        float twill = sin(phase) * 0.56 + sin(phase * 2.0 + 0.5) * 0.14;
        float weft = sin((wpx.x - wpx.y * flip) * 1.5707963) * 0.16; // 2*PI / 4.0
        float colEdge = abs(fract(wpx.x / 16.0) - 0.5) * 2.0;
        float seam = smoothstep(0.84, 0.96, colEdge) * -0.14;
        float weaveRelief = clamp(twill * 0.68 + weft * 0.28 + seam * 1.15, -1.0, 1.0);

        // Composite warped herringbone onto Tuxedo's #f0f0f0 alabaster cloth base (matching to_la opacity 0.88)
        vec3 baseWall = vec3(0.941, 0.941, 0.941);
        float wAlpha = abs(weaveRelief) * 0.22;
        vec3 clothBase = weaveRelief >= 0.0
          ? mix(baseWall, vec3(1.0), wAlpha)
          : mix(baseWall, vec3(0.0), wAlpha);

        // Physically exact 3D normal from analytical dh/dr + subtle anisotropic weave micro-bump
        float bumpScale = clamp(abs(dhdr) * 1.2 + g1 * eff, 0.0, 1.0);
        vec3 N = normalize(vec3(
          -dir.x * dhdr + weaveRelief * 0.07 * flip * bumpScale,
          -dir.y * dhdr + weaveRelief * 0.07 * bumpScale,
          1.0
        ));

        // Coherent overhead gallery studio lamp vector (smoothly tracked via uAngle)
        vec2 light2D = vec2(cos(uAngle), sin(uAngle));
        vec3 L = normalize(vec3(light2D.x * 0.72, light2D.y * 0.72, 0.69));
        vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));

        // Differential diffuse lighting relative to flat cloth (flat cloth = 0.0 -> ZERO fake spotlight!)
        float diffLight = dot(N, L) - L.z;
        // Concave ambient occlusion inside fingertip pit, gently shifted toward the shadow-casting near rim (+light2D)
        vec2 aoOff = dv - light2D * 10.0;
        float pitAO = exp(-dot(aoOff, aoOff) / (2.0 * 44.0 * 44.0)) * eff * 0.24 + g1 * eff * 0.16;

        float shadowAmt = clamp(max(0.0, -diffLight) * 1.55 + pitAO, 0.0, 0.72);
        float litSlope  = max(0.0, diffLight);
        // Anisotropic silk thread brilliance: alternating chevron twill columns catch subtly distinct light angles!
        float aniso = 0.84 + 0.24 * clamp(dot(vec2(flip * 0.707, 0.707), light2D), -1.0, 1.0);
        // Silk specular gleams strictly on sloped ridges/concave walls facing the lamp (never on flat cloth)
        float specMask  = smoothstep(0.02, 0.22, litSlope);
        float spec      = pow(max(0.0, dot(N, H)), 18.0) * specMask * aniso * (0.72 + 0.28 * max(0.0, weaveRelief));
        float litAmt    = clamp(litSlope * 1.45 * (0.92 + 0.14 * aniso) + spec * 0.65, 0.0, 1.0);

        // Shade the warped herringbone cloth directly so fibers curve realistically through shadow & champagne silk sheen
        vec3 shadowTint = vec3(0.26, 0.23, 0.21);
        vec3 goldHi     = vec3(0.98, 0.90, 0.68);
        vec3 col = mix(clothBase, clothBase * shadowTint, shadowAmt);
        col = mix(col, vec3(0.995, 0.99, 0.98), clamp(litAmt * 0.44, 0.0, 0.56));
        col = mix(col, goldHi, clamp(spec * 0.55 + litSlope * 0.18 * env, 0.0, 0.48));

        // On real Tuxedo, opaque core masks out flat un-warped tuxedo.png underneath (ZERO double-weave ghosting!)
        // and feathers smoothly to 0 at the outer boundary where warp == 0 and diffLight == 0!
        float warpStrength = eff * (g1 * 0.95 + g2 * 0.55) + abs(foldEnv * sFold) * 0.65;
        float warpMask = exactCloth ? smoothstep(0.015, 0.42, warpStrength) : 0.0;
        float translA = clamp(shadowAmt * 0.68 + litAmt * 0.52 + abs(dhdr) * 0.22, 0.0, 0.52) * smoothstep(0.004, 0.06, env);
        float a = clamp(max(warpMask * 0.95, translA) * fade, 0.0, exactCloth ? 0.97 : 0.48);
        if (a < 0.004) discard;
        gl_FragColor = vec4(col * a, a);
      } else if (uMode == 12) {
        // SPIDER: GPU-powered reflective Manhattan skyscraper glass curtain-wall facade!
        // 128x128px curtain-wall panes with dark anodized aluminum mullions, floor spandrels,
        // per-pane micro-tilted sky/cloud/city reflections & real-time pointer sunlight glint.
        vec2 cssPx = px;
        float scrollY = uTide.y;
        vec2 wPx = vec2(cssPx.x, cssPx.y + scrollY);
        vec2 paneId = floor(wPx / 128.0);
        vec2 lp = mod(wPx, 128.0);
        vec2 paneUv = lp / 128.0;

        // Deterministic per-pane subtle architectural tilt (makes reflections step authentically across panes!)
        float pSeed = hash(paneId + vec2(17.3, 41.7));
        vec2 tilt = vec2(pSeed - 0.5, fract(pSeed * 13.7) - 0.5) * 0.055;

        bool inVertMullion = lp.x < 4.5 || lp.x >= 123.5;
        bool inSpandrel = lp.y < 11.5 || lp.y >= 123.0;
        bool inTransom = lp.y >= 60.0 && lp.y < 63.0;
        bool inBevel = (!inVertMullion && !inSpandrel) && (lp.x < 6.0 || lp.x >= 122.0 || lp.y < 13.0 || lp.y >= 121.5);

        vec3 col;
        if (inVertMullion || inSpandrel) {
          float brush = vnoise(vec2(wPx.x * 0.12, wPx.y * 0.04)) * 0.07;
          bool edgeRim = (lp.x >= 3.2 && lp.x < 4.5) || (lp.x >= 123.5 && lp.x < 124.8) || (lp.y >= 10.2 && lp.y < 11.5);
          bool spRib = inSpandrel && !inVertMullion && lp.y >= 4.0 && lp.y < 6.0;
          col = vec3(0.16, 0.21, 0.28) + brush;
          if (edgeRim) col += vec3(0.24, 0.29, 0.36);
          if (spRib) col += vec3(0.10, 0.13, 0.18);
          // Subtle pointer specular glint along steel mullions
          float mDist = length(cssPx - uMouse);
          col += vec3(0.22, 0.30, 0.42) * exp(-mDist * mDist / 26000.0) * uTide.x;
        } else if (inTransom) {
          col = vec3(0.24, 0.30, 0.38);
        } else {
          // Sunlit reflective Manhattan glass pane (deeper twilight-azure contrast so white thrown webs pop!)
          vec2 skyUv = vUv + tilt;
          vec3 skyTop = vec3(0.42, 0.62, 0.84);
          vec3 skyMid = vec3(0.64, 0.78, 0.90);
          vec3 skyBot = vec3(0.76, 0.81, 0.88);
          vec3 skyCol = skyUv.y > 0.48
            ? mix(skyMid, skyTop, smoothstep(0.48, 1.0, skyUv.y))
            : mix(skyBot, skyMid, smoothstep(0.0, 0.48, skyUv.y));

          // Soft sunlit clouds reflected in the curtain-wall glass
          float cl = vnoise(skyUv * vec2(4.2, 3.0) + vec2(1.7, 0.4)) * 0.65
                   + vnoise(skyUv * vec2(9.5, 6.8) + vec2(3.1, 2.2)) * 0.35;
          float cloudMask = smoothstep(0.48, 0.82, cl);
          skyCol = mix(skyCol, vec3(0.95, 0.98, 1.0), cloudMask * 0.46);

          // Adjacent Manhattan skyscraper silhouette reflected in lower glass bands
          float bldgCol = floor(skyUv.x * 11.0 + pSeed * 0.35);
          float bldgH = 0.16 + hash(vec2(bldgCol, 9.1)) * 0.32;
          float inRefTower = step(skyUv.y, bldgH);
          vec3 towerGlass = vec3(0.44, 0.55, 0.70) + 0.06 * step(0.5, fract(skyUv.y * 42.0));
          skyCol = mix(skyCol, towerGlass, inRefTower * 0.38);

          // Subtle warm golden lit office interior peeking through select skyscraper windows!
          float py = (lp.y - 11.5) / 111.5;
          if (pSeed > 0.76 && py > 0.24 && py < 0.88) {
            float officeGlow = smoothstep(0.24, 0.48, py) * (1.0 - smoothstep(0.75, 0.90, py));
            skyCol = mix(skyCol, vec3(0.96, 0.84, 0.62), officeGlow * 0.28);
          }

          // Subtle architectural interior depth (upper ceiling slab + faint Venetian blinds)
          float ceilingShade = smoothstep(0.32, 0.0, py) * 0.18;
          float blinds = step(0.82, fract(lp.y / 6.0)) * smoothstep(0.56, 0.05, py) * 0.05;
          skyCol -= vec3(ceilingShade + blinds) * vec3(0.85, 0.90, 1.0);

          // Crisp diagonal glass specular reflection streaks
          float diag = fract(skyUv.x * 1.35 + (1.0 - skyUv.y) * 0.85 + pSeed * 0.18);
          float streak = exp(-pow((diag - 0.28) * 13.5, 2.0)) * 0.26
                       + exp(-pow((diag - 0.66) * 18.5, 2.0)) * 0.18;
          skyCol += vec3(0.96, 0.99, 1.0) * streak;

          // Real-time GPU pointer sun-glint sweeping across the glass panes (0 when cursor idle)
          vec2 toM = (cssPx - uMouse) / max(uRes.y, 1.0);
          float glintBand = exp(-pow((toM.x * 0.85 + toM.y * 0.55) * 6.5, 2.0)) * exp(-dot(toM, toM) * 4.2);
          skyCol += vec3(0.98, 0.99, 1.0) * glintBand * 0.36 * uTide.x;

          // Inner glass gasket shadow & metallic bezel rim
          float edgeD = min(min(paneUv.x - 0.035, 0.965 - paneUv.x), min(paneUv.y - 0.09, 0.96 - paneUv.y));
          skyCol -= smoothstep(0.048, 0.0, edgeD) * 0.14;
          if (inBevel) skyCol = mix(skyCol, vec3(0.94, 0.97, 1.0), 0.50);
          col = clamp(skyCol, 0.0, 1.0);
        }
        float a = clamp(0.92 * uFade, 0.0, 0.94);
        gl_FragColor = vec4(col * a, a);
      } else {
        discard;
      }
    }
    `
  );

  // --- Program 3A: Ping-Pong GPU Fluid / Bleed / Drip Simulation Step ---
  // Runs real pixel-level watercolor capillary fiber bleed (Pastel), viscous gravity drips (Ice Cream),
  // and volume-proportional washi capillary ink bleed (Manga) — ZERO circular cursor spotlights!
  const simProg = makeProg(
    `
    attribute vec2 aQuad;
    varying vec2 vUv;
    void main() {
      vUv = aQuad * 0.5 + 0.5;
      gl_Position = vec4(aQuad, 0.0, 1.0);
    }
    `,
    `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    varying vec2 vUv;
    uniform sampler2D uPrev;
    uniform vec2 uTexel;
    uniform vec2 uRes;
    uniform float uTime;
    uniform int uSimMode; // 1=pastel watercolor bleed, 2=iceCream waffle-grid gravity drip, 3=manga volume ink bleed
    uniform vec4 uBrush;  // (xNorm, yNorm, radiusNorm, strength)
    uniform vec4 uBrushCol; // (r, g, b, wetness)

    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float vnoise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
    }

    void main() {
      vec4 cur = texture2D(uPrev, vUv);
      float tDith = (hash(vUv * 421.3 + mod(uTime, 31.0)) - 0.5) / 255.0;
      float paper = vnoise(vUv * vec2(110.0, 72.0)) * 0.65 + vnoise(vUv * vec2(260.0, 180.0)) * 0.35;

      vec4 next = cur;

      if (uSimMode == 1) {
        // PASTEL: Realistic randomized watercolor-on-paper capillary bleed + wet-edge pigment pooling!
        vec2 ang = vec2(cos(paper * 6.2831), sin(paper * 6.2831)) * uTexel * 1.45;
        vec4 nL = texture2D(uPrev, vUv + vec2(-uTexel.x, 0.0));
        vec4 nR = texture2D(uPrev, vUv + vec2(uTexel.x, 0.0));
        vec4 nU = texture2D(uPrev, vUv + vec2(0.0, uTexel.y));
        vec4 nD = texture2D(uPrev, vUv + vec2(0.0, -uTexel.y));
        vec4 nF = texture2D(uPrev, vUv + ang);
        // Weighted average biased by paper fiber valleys -> irregular organic watercolor bleed!
        vec4 avg = (nL + nR + nU + nD + nF * 1.8) / 5.8;
        float wicking = (0.14 + 0.24 * paper) * smoothstep(0.01, 0.45, avg.a);
        // Pigment pooling at the drying boundary (edge where wet meets dry paper concentrates slightly!)
        float edge = clamp(avg.a - cur.a, 0.0, 1.0);
        next.rgb = (cur.a + avg.a > 0.001) ? mix(cur.rgb, avg.rgb, wicking) : cur.rgb;
        next.a = mix(cur.a, avg.a, wicking) + edge * 0.045 * paper;
        // Gentle drying (~3.0s linger) with dithered 8-bit fade
        next.a = max(0.0, next.a - 0.0046 + tDith);
      } else if (uSimMode == 2) {
        // ICE CREAM: Viscous gravity-dripping glossy stain physically channeled by the 64px 45-deg waffle-cone grid!
        // Exact top-left CSS pixel coordinate matching #surface-texture (assets/textures/iceCream.png)
        vec2 wpx = vec2(vUv.x * uRes.x, (1.0 - vUv.y) * uRes.y);
        vec2 wRot = vec2(wpx.x + wpx.y, wpx.x - wpx.y) / 64.0;
        vec2 wf = fract(wRot) - 0.5;
        vec2 waf = abs(wf);
        float wMax = max(waf.x, waf.y);
        // Raised waffle rib (1.0 on crest) vs deep recessed diamond pocket (0.0 inside well)
        float wRidge = smoothstep(0.30, 0.45, wMax);
        float wGroove = smoothstep(0.14, 0.34, wMax) * (1.0 - smoothstep(0.38, 0.48, wMax));
        // Bottom V-corner pocket inside each diamond where melting cream catches & pools before spilling over!
        float vPocket = smoothstep(0.05, 0.34, wf.x) * smoothstep(0.05, 0.34, -wf.y) * (1.0 - wRidge);

        // Exact 45-deg screen-space pixel step in UV coordinates (invariant to viewport aspect ratio)
        vec2 pxStep = 1.0 / max(uRes, vec2(1.0));
        // Groove steering: waf.x > waf.y => down-left wall (upstream +x, +y_uv); waf.y >= waf.x => down-right wall (upstream -x, +y_uv)
        float steerX = (waf.x > waf.y) ? 1.0 : -1.0;
        // Blend smoothly near the diagonal center seam so cream splits cleanly down both sides of a ridge apex
        float steerAmt = smoothstep(0.02, 0.14, abs(waf.x - waf.y)) * (0.45 + 0.55 * wGroove);

        float dripCh = smoothstep(0.28, 0.86, vnoise(vec2(wRot.x * 1.65, wRot.y * 1.65)));
        vec2 diagUpUv = vUv + vec2(steerX * pxStep.x * (1.35 + 1.55 * steerAmt), pxStep.y * (1.55 + 1.15 * dripCh));
        float upDiagA = texture2D(uPrev, diagUpUv).a;
        float upVertA = texture2D(uPrev, vUv + vec2(0.0, pxStep.y * 2.2)).a;
        float headA = max(cur.a, max(upDiagA, upVertA));

        // Raised waffle ribs resist thin drips (only thick pooled scoops overflow a rib!); recessed grooves speed flow diagonally!
        float ridgePass = mix(1.0, smoothstep(0.32, 0.70, headA), wRidge * 0.78);
        float flowSpeed = (0.95 + dripCh * 2.15 + wGroove * 1.45) * ridgePass * (1.0 - vPocket * 0.40);
        float pullPx = flowSpeed * smoothstep(0.10, 0.62, headA);

        // Advect diagonally along the 45-deg waffle groove (and vertically when overflowing a ridge crest)
        float diagBias = mix(0.88 * steerAmt, 0.18 * steerAmt, wRidge);
        vec2 srcUv = vUv + vec2(steerX * pxStep.x * pullPx * diagBias, pxStep.y * pullPx);
        vec4 up = texture2D(uPrev, srcUv);
        // Secondary diagonal groove neighbor keeps stains clinging cleanly inside the recessed diamond tracks
        vec4 grooveIn = texture2D(uPrev, vUv + vec2(steerX * pxStep.x * 1.1, pxStep.y * 1.1));
        vec4 nL = texture2D(uPrev, vUv + vec2(-uTexel.x, 0.0));
        vec4 nR = texture2D(uPrev, vUv + vec2(uTexel.x, 0.0));

        float takeUp = smoothstep(0.06, 0.40, up.a) * (0.34 + dripCh * 0.28 + wGroove * 0.18) * mix(1.0, 0.55, wRidge);
        next = mix(cur, up, takeUp);
        // Pocket pooling: deep waffle wells gently draw thick melted cream from their upper sloped inner walls
        float poolPull = vPocket * smoothstep(0.18, 0.60, grooveIn.a) * 0.12;
        next = mix(next, grooveIn, poolPull);
        next = mix(next, (nL + nR) * 0.5, 0.022 * (1.0 - wRidge * 0.7));

        // Differential waffle retention: melted ice cream pools & lingers longer inside deep waffle wells,
        // while raised crispy waffle ridges shed & thin out faster so the diamond waffle grid stays etched in the stain!
        float fadeRate = mix(0.00145, 0.0042, wRidge) * (1.0 - vPocket * 0.25);
        next.a = max(0.0, next.a - fadeRate + tDith);
      } else {
        // MANGA (uSimMode == 3): Volume-proportional randomized sumi-e capillary bleed on washi paper (~4.0s linger)
        // Heavy ink pools bleed outward along washi fibers; thin dry-brush barely bleeds!
        float fiber = vnoise(vec2(vUv.x * 165.0, vUv.y * 54.0)); // horizontal fibrous washi grain
        vec4 nL = texture2D(uPrev, vUv + vec2(-uTexel.x * 1.35, 0.0));
        vec4 nR = texture2D(uPrev, vUv + vec2(uTexel.x * 1.35, 0.0));
        vec4 nU = texture2D(uPrev, vUv + vec2(0.0, uTexel.y * 1.1));
        vec4 nD = texture2D(uPrev, vUv + vec2(0.0, -uTexel.y * 1.1));
        vec4 avg = (nL * 1.3 + nR * 1.3 + nU + nD) / 4.6;
        // Bleed strength scales nonlinearly with ink volume (avg.a)!
        float volBleed = smoothstep(0.24, 0.85, avg.a) * (0.06 + 0.22 * fiber);
        next.rgb = mix(cur.rgb, avg.rgb, volBleed);
        next.a = mix(cur.a, avg.a, volBleed);
        next.a = max(0.0, next.a - 0.0034 + tDith);
      }

      // Stamp new pigment when brush is active (irregular fiber-modulated brush footprint, never a hard circle!)
      if (uBrush.w > 0.001) {
        vec2 aspect = vec2(uTexel.y / max(0.0001, uTexel.x), 1.0);
        float d = length((vUv - uBrush.xy) * aspect);
        float edgeNoise = (0.72 + 0.56 * paper) * uBrush.z;
        float stamp = smoothstep(edgeNoise, edgeNoise * 0.22, d) * uBrush.w;
        if (stamp > 0.002) {
          float outA = clamp(next.a + stamp * (1.0 - next.a * 0.55), 0.0, 1.0);
          next.rgb = mix(next.rgb, uBrushCol.rgb, clamp(stamp * 1.35, 0.0, 1.0));
          next.a = outA;
        }
      }

      gl_FragColor = next;
    }
    `
  );

  // --- Program 3B: Display Pass for Ping-Pong FBO (adds wet-edge rim on Pastel & glossy relief on Ice Cream!) ---
  const blitProg = makeProg(
    `
    attribute vec2 aQuad;
    varying vec2 vUv;
    void main() {
      vUv = aQuad * 0.5 + 0.5;
      gl_Position = vec4(aQuad, 0.0, 1.0);
    }
    `,
    `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    varying vec2 vUv;
    uniform sampler2D uTex;
    uniform vec2 uTexel;
    uniform vec2 uRes;
    uniform int uSimMode;
    uniform float uOutFade;

    void main() {
      vec4 c = texture2D(uTex, vUv);
      if (c.a < 0.012 || uOutFade < 0.005) discard;
      float gHash = fract(sin(dot(floor(vUv / uTexel), vec2(127.1, 311.7))) * 43758.5453);

      if (uSimMode == 1) {
        // Pastel Watercolor: 300gsm cold-press cotton granulation + wet-edge backrun pigment pooling!
        float aL = texture2D(uTex, vUv + vec2(-uTexel.x * 2.0, 0.0)).a;
        float aR = texture2D(uTex, vUv + vec2(uTexel.x * 2.0, 0.0)).a;
        float aU = texture2D(uTex, vUv + vec2(0.0, uTexel.y * 2.0)).a;
        float aD = texture2D(uTex, vUv + vec2(0.0, -uTexel.y * 2.0)).a;
        float grad = length(vec2(aR - aL, aU - aD));
        float rim = smoothstep(0.045, 0.30, grad);
        float gran = 0.90 + 0.18 * gHash;
        vec3 col = mix(c.rgb * gran, c.rgb * 0.74, rim * 0.68);
        float a = clamp(c.a * 0.52 * (0.94 + 0.12 * gHash) + rim * 0.18, 0.0, 0.70) * uOutFade;
        gl_FragColor = vec4(col * a, a);
      } else if (uSimMode == 2) {
        // Ice Cream: glossy 3D gelateria glaze nested physically inside the 64px 45-deg waffle-cone grid!
        vec2 wpx = vec2(vUv.x * uRes.x, (1.0 - vUv.y) * uRes.y);
        vec2 wRot = vec2(wpx.x + wpx.y, wpx.x - wpx.y) / 64.0;
        vec2 wf = fract(wRot) - 0.5;
        vec2 waf = abs(wf);
        float wMax = max(waf.x, waf.y);
        float wRidge = smoothstep(0.30, 0.46, wMax);
        // Waffle-rib bevel gradient bends the glossy glaze normal over the raised waffle grid beneath!
        vec2 bevelGrad = (waf.x > waf.y)
          ? vec2(sign(wf.x), -sign(wf.x))
          : vec2(sign(wf.y),  sign(wf.y));
        float bevelStr = smoothstep(0.24, 0.44, wMax) * (1.0 - smoothstep(0.44, 0.50, wMax)) * 0.52;

        float aL = texture2D(uTex, vUv + vec2(-uTexel.x * 2.2, 0.0)).a;
        float aR = texture2D(uTex, vUv + vec2(uTexel.x * 2.2, 0.0)).a;
        float aU = texture2D(uTex, vUv + vec2(0.0, uTexel.y * 2.2)).a;
        float aD = texture2D(uTex, vUv + vec2(0.0, -uTexel.y * 2.2)).a;
        vec3 n = normalize(vec3((aL - aR) * 2.8 + bevelGrad.x * bevelStr, (aD - aU) * 2.8 + bevelGrad.y * bevelStr, 0.52));
        vec3 L = normalize(vec3(-0.4, 0.6, 0.7));
        float specSharp = pow(max(0.0, dot(n, L)), 18.0);
        float specSoft  = pow(max(0.0, dot(n, L)), 4.0) * 0.24;
        float sss = smoothstep(0.06, 0.36, c.a) * (1.0 - smoothstep(0.36, 0.78, c.a)) * 0.16;
        float shade = clamp(dot(n, normalize(vec3(0.4, -0.6, 0.7))), 0.0, 1.0);
        // Subtle inner-rim shadow where melted cream pools deep inside waffle pockets
        float wellRim = smoothstep(0.24, 0.38, wMax) * (1.0 - wRidge) * 0.09;
        vec3 col = c.rgb * (0.90 + 0.12 * shade + sss - wellRim) + vec3(1.0, 0.99, 0.96) * (specSharp * 0.54 + specSoft);
        // Raised crispy waffle ridges subtly poke through thinning edges of melted stains!
        float ridgeThin = 1.0 - wRidge * (1.0 - smoothstep(0.22, 0.66, c.a)) * 0.46;
        float a = smoothstep(0.04, 0.22, c.a) * 0.86 * ridgeThin * uOutFade;
        gl_FragColor = vec4(col * a, a);
      } else {
        // Manga Sumi-e Ink: carbon wash soaking into fibrous washi paper with crisp nijimi outer halo
        float aL = texture2D(uTex, vUv + vec2(-uTexel.x * 2.0, 0.0)).a;
        float aR = texture2D(uTex, vUv + vec2(uTexel.x * 2.0, 0.0)).a;
        float aU = texture2D(uTex, vUv + vec2(0.0, uTexel.y * 2.0)).a;
        float aD = texture2D(uTex, vUv + vec2(0.0, -uTexel.y * 2.0)).a;
        float ring = max(0.0, (aL + aR + aU + aD) * 0.25 - c.a);
        float kasure = 0.88 + 0.22 * gHash;
        vec3 col = mix(c.rgb, c.rgb + vec3(0.10), clamp(ring * 2.2, 0.0, 0.35));
        float a = clamp(c.a * 0.64 * kasure + ring * 0.14, 0.0, 0.80) * uOutFade;
        gl_FragColor = vec4(col * a, a);
      }
    }
    `
  );

  if (!starProg || !quadProg || !simProg || !blitProg) return null;

  // Spectral RGB palette (vivid jewel-like O/B, A/F, G, K/M astrophotography temperatures)
  const SPECTRAL = [
    [0.62, 0.86, 1.00], // O/B brilliant sapphire-blue
    [0.96, 0.98, 1.00], // A/F radiant crisp white
    [1.00, 0.94, 0.78], // G luminous warm gold-white
    [1.00, 0.68, 0.42], // K/M vibrant amber-rose supergiant
  ];

  // Deterministic PRNG for dazzling 1,400-star 3-viewport parallax sky + all 24 real constellations
  let s = 0x51a7f13d;
  const rand = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };

  const verts = [];
  // 1. Add 1,400 brilliant deep-sky stars spanning y in [0, DARK_SKY_PAGES] (with a lush Milky Way band!)
  for (let i = 0; i < 1400; i++) {
    let x = rand(), y = rand() * DARK_SKY_PAGES;
    if (i < 480) {
      const bandBase = Math.floor(rand() * DARK_SKY_PAGES);
      const t = rand();
      const spread = (rand() + rand() - 1) * 0.24;
      x = Math.max(0.005, Math.min(0.995, t + spread * 0.6));
      y = ((bandBase + 1.0 - t * 0.85 - 0.08 + spread) % DARK_SKY_PAGES + DARK_SKY_PAGES) % DARK_SKY_PAGES;
    }
    const rMag = rand();
    const mag = rMag > 0.955 ? 1.85 + rand() * 0.55 : rMag > 0.78 ? 1.15 + rand() * 0.58 : 0.58 + rand() * 0.55;
    const sp = SPECTRAL[rMag > 0.88 ? 0 : rMag > 0.74 ? 3 : rMag > 0.42 ? 1 : 2];
    verts.push(x, y, mag, sp[0], sp[1], sp[2], rand(), -1.0);
  }
  // 2. Add all 24 real constellations with boosted jewel magnitudes
  for (let ci = 0; ci < CONSTELLATIONS.length; ci++) {
    for (const [x, y, mag, spIdx] of CONSTELLATIONS[ci].pts) {
      const sp = SPECTRAL[spIdx] || SPECTRAL[1];
      verts.push(x, y, mag * 1.12, sp[0], sp[1], sp[2], rand(), ci);
    }
  }

  const starCount = verts.length / 8;
  const starBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, starBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);

  const quadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  // Attribute & uniform locations
  const sAttrs = [
    [gl.getAttribLocation(starProg, 'aPos'), 2, 0],
    [gl.getAttribLocation(starProg, 'aMag'), 1, 2],
    [gl.getAttribLocation(starProg, 'aCol'), 3, 3],
    [gl.getAttribLocation(starProg, 'aPhase'), 1, 6],
    [gl.getAttribLocation(starProg, 'aConst'), 1, 7],
  ];
  const sTime = gl.getUniformLocation(starProg, 'uTime');
  const sRes = gl.getUniformLocation(starProg, 'uRes');
  const sMouse = gl.getUniformLocation(starProg, 'uMouse');
  const sCursorFade = gl.getUniformLocation(starProg, 'uCursorFade');
  const sScroll = gl.getUniformLocation(starProg, 'uScroll');
  const sGlow = gl.getUniformLocation(starProg, 'uGlow[0]');
  const sDpr = gl.getUniformLocation(starProg, 'uDpr');
  const glowArr = new Float32Array(24);

  const qPos = gl.getAttribLocation(quadProg, 'aQuad');
  const qTime = gl.getUniformLocation(quadProg, 'uTime');
  const qRes = gl.getUniformLocation(quadProg, 'uRes');
  const qMouse = gl.getUniformLocation(quadProg, 'uMouse');
  const qFade = gl.getUniformLocation(quadProg, 'uFade');
  const qMode = gl.getUniformLocation(quadProg, 'uMode');
  const qTide = gl.getUniformLocation(quadProg, 'uTide');
  const qAngle = gl.getUniformLocation(quadProg, 'uAngle');

  // Ping-pong FBO pair for real GPU watercolor bleed, ice-cream gravity drips & sumi-e ink diffusion
  const simPos = gl.getAttribLocation(simProg, 'aQuad');
  const simPrev = gl.getUniformLocation(simProg, 'uPrev');
  const simTexel = gl.getUniformLocation(simProg, 'uTexel');
  const simRes = gl.getUniformLocation(simProg, 'uRes');
  const simTime = gl.getUniformLocation(simProg, 'uTime');
  const simModeLoc = gl.getUniformLocation(simProg, 'uSimMode');
  const simBrush = gl.getUniformLocation(simProg, 'uBrush');
  const simBrushCol = gl.getUniformLocation(simProg, 'uBrushCol');

  const blitPos = gl.getAttribLocation(blitProg, 'aQuad');
  const blitTex = gl.getUniformLocation(blitProg, 'uTex');
  const blitTexel = gl.getUniformLocation(blitProg, 'uTexel');
  const blitRes = gl.getUniformLocation(blitProg, 'uRes');
  const blitModeLoc = gl.getUniformLocation(blitProg, 'uSimMode');
  const blitOutFade = gl.getUniformLocation(blitProg, 'uOutFade');

  let fboW = 1, fboH = 1, fboIdx = 0;
  let fbosReady = false;
  let glDirty = false;
  const fbos = [null, null];
  function makeFbo(w, h) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fb, tex };
  }
  function releaseFbos() {
    for (let i = 0; i < 2; i++) {
      if (fbos[i]) {
        gl.deleteFramebuffer(fbos[i].fb);
        gl.deleteTexture(fbos[i].tex);
        fbos[i] = null;
      }
    }
    fbosReady = false;
    fboIdx = 0;
  }
  function ensureFbos() {
    const nw = Math.max(64, Math.min(960, Math.round(curW * 0.55)));
    const nh = Math.max(64, Math.min(600, Math.round(curH * 0.55)));
    if (fbosReady && fboW === nw && fboH === nh && fbos[0] && fbos[1]) return;
    releaseFbos();
    fboW = nw; fboH = nh;
    fbos[0] = makeFbo(fboW, fboH);
    fbos[1] = makeFbo(fboW, fboH);
    fbosReady = true;
  }

  gl.enable(gl.BLEND);
  let curW = 1, curH = 1, curDpr = 1;

  function drawQuad(mode, timeSec, mx, my, fade, tideVec = null, angle = 0.78) {
    gl.useProgram(quadProg);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.enableVertexAttribArray(qPos);
    gl.vertexAttribPointer(qPos, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1f(qTime, timeSec);
    gl.uniform2f(qRes, vp.cssW, vp.cssH);
    gl.uniform2f(qMouse, mx, my);
    gl.uniform1f(qFade, fade);
    gl.uniform1i(qMode, mode);
    if (qTide) {
      if (tideVec) gl.uniform4f(qTide, tideVec[0], tideVec[1], tideVec[2], tideVec[3]);
      else gl.uniform4f(qTide, 0, 0, 0, 0);
    }
    if (qAngle) gl.uniform1f(qAngle, angle);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  let lastFxPass = { kind: 'none' };

  function drawFxPass(ctxGl, pw, ph, { worldActive } = { worldActive: false }) {
    if (lastFxPass.kind === 'none') return;
    const fxScale = (worldActive && fxMode() === 'subtle') ? 0.56 : 1.0;

    if (lastFxPass.kind === 'fbo') {
      const { simMode, outFade } = lastFxPass;
      const cur = fbos[fboIdx];
      if (!cur) return;
      ctxGl.enable(ctxGl.BLEND);
      // True GPU hardware multiply glazing for Pastel watercolor & Manga ink directly onto the 3D world!
      if (worldActive && (simMode === 1 || simMode === 3)) {
        ctxGl.blendFunc(ctxGl.DST_COLOR, ctxGl.ONE_MINUS_SRC_ALPHA);
      } else {
        ctxGl.blendFunc(ctxGl.ONE, ctxGl.ONE_MINUS_SRC_ALPHA);
      }
      ctxGl.useProgram(blitProg);
      ctxGl.bindBuffer(ctxGl.ARRAY_BUFFER, quadBuf);
      ctxGl.enableVertexAttribArray(blitPos);
      ctxGl.vertexAttribPointer(blitPos, 2, ctxGl.FLOAT, false, 0, 0);
      ctxGl.activeTexture(ctxGl.TEXTURE0);
      ctxGl.bindTexture(ctxGl.TEXTURE_2D, cur.tex);
      ctxGl.uniform1i(blitTex, 0);
      ctxGl.uniform2f(blitTexel, 1 / fboW, 1 / fboH);
      if (blitRes) ctxGl.uniform2f(blitRes, curW, curH);
      ctxGl.uniform1i(blitModeLoc, simMode);
      if (blitOutFade) ctxGl.uniform1f(blitOutFade, outFade * fxScale);
      ctxGl.drawArrays(ctxGl.TRIANGLE_STRIP, 0, 4);
      return;
    }

    if (lastFxPass.kind === 'dark') {
      const { timeSec, mx, my, introAlpha, cursorFade, scrollNorm } = lastFxPass;
      ctxGl.blendFunc(ctxGl.ONE, ctxGl.ONE_MINUS_SRC_ALPHA);
      drawQuad(0, timeSec, mx, my, introAlpha * fxScale, [scrollNorm, 0, 0, 0]);

      ctxGl.blendFunc(ctxGl.SRC_ALPHA, ctxGl.ONE);
      ctxGl.useProgram(starProg);
      ctxGl.bindBuffer(ctxGl.ARRAY_BUFFER, starBuf);
      const stride = 8 * 4;
      for (const [loc, size, off] of sAttrs) {
        if (loc >= 0) {
          ctxGl.enableVertexAttribArray(loc);
          ctxGl.vertexAttribPointer(loc, size, ctxGl.FLOAT, false, stride, off * 4);
        }
      }
      ctxGl.uniform1f(sTime, timeSec);
      ctxGl.uniform2f(sRes, vp.cssW, vp.cssH);
      ctxGl.uniform2f(sMouse, mx, my);
      if (sCursorFade) ctxGl.uniform1f(sCursorFade, cursorFade * introAlpha * fxScale);
      if (sScroll) ctxGl.uniform1f(sScroll, scrollNorm);
      ctxGl.uniform1fv(sGlow, glowArr);
      ctxGl.uniform1f(sDpr, vp.dpr * (0.45 + 0.55 * introAlpha));
      ctxGl.drawArrays(ctxGl.POINTS, 0, starCount);
      return;
    }

    if (lastFxPass.kind === 'quad') {
      const { mode, timeSec, mx, my, fade, tideVec, angle, scissored, minX, minY, maxX, maxY } = lastFxPass;
      ctxGl.blendFunc(ctxGl.ONE, ctxGl.ONE_MINUS_SRC_ALPHA);
      if (scissored) {
        const sx = Math.max(0, Math.floor(minX * vp.dpr));
        const sy = Math.max(0, Math.floor((vp.cssH - maxY) * vp.dpr));
        const sx2 = Math.min(pw, Math.ceil(maxX * vp.dpr));
        const sy2 = Math.min(ph, Math.ceil((vp.cssH - minY) * vp.dpr));
        const sw = sx2 - sx;
        const sh = sy2 - sy;
        if (sw <= 0 || sh <= 0) return;
        ctxGl.enable(ctxGl.SCISSOR_TEST);
        ctxGl.scissor(sx, sy, sw, sh);
        drawQuad(mode, timeSec, mx, my, fade * fxScale, tideVec, angle);
        ctxGl.disable(ctxGl.SCISSOR_TEST);
      } else {
        drawQuad(mode, timeSec, mx, my, fade * fxScale, tideVec, angle);
      }
    }
  }

  vp.registerFxRenderer(drawFxPass);
  const unsubLost = vp.onContextLost(() => {
    glDirty = false;
    lastFxPass = { kind: 'none' };
  });
  const unsubRestored = vp.onContextRestored(() => {
    unsubLost();
    unsubRestored();
    if (typeof onRestored === 'function') onRestored();
  });

  return {
    isLost() { return vp.isLost(); },
    resize(w, h, dpr) {
      if (vp.isLost()) return;
      curW = Math.max(1, Math.round(w));
      curH = Math.max(1, Math.round(h));
      curDpr = Math.max(0.5, Number(dpr) || 1);
      const changed = vp.resize(curW, curH, curDpr);
      if (changed && fbosReady) ensureFbos();
      if (changed) glDirty = true;
    },
    clear() {
      lastFxPass = { kind: 'none' };
      vp.setFxActive(false);
      if (!glDirty && !vp.isWorldActive()) return;
      glDirty = false;
      vp.compositeNow();
    },
    releaseFbos,
    clearFbo() {
      if (!vp.isLost()) {
        if (vp.isWebGL2) gl.bindVertexArray(null);
        gl.disable(gl.SCISSOR_TEST);
        for (let i = 0; i < 2; i++) {
          if (!fbos[i]) continue;
          gl.bindFramebuffer(gl.FRAMEBUFFER, fbos[i].fb);
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }
      lastFxPass = { kind: 'none' };
      vp.setFxActive(false);
      glDirty = false;
      vp.compositeNow();
    },
    stepAndRenderFbo(simMode, timeSec, brushVec, brushCol, outFade = 1.0) {
      if (vp.isLost()) return;
      ensureFbos();
      if (!fbos[0] || !fbos[1]) return;
      if (vp.isWebGL2) gl.bindVertexArray(null);
      gl.disable(gl.SCISSOR_TEST);
      const src = fbos[fboIdx];
      const dst = fbos[1 - fboIdx];
      // 1. Diffusion / Drip simulation step into dst FBO (offscreen, no blending!)
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
      gl.viewport(0, 0, fboW, fboH);
      gl.useProgram(simProg);
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
      gl.enableVertexAttribArray(simPos);
      gl.vertexAttribPointer(simPos, 2, gl.FLOAT, false, 0, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, src.tex);
      gl.uniform1i(simPrev, 0);
      gl.uniform2f(simTexel, 1 / fboW, 1 / fboH);
      if (simRes) gl.uniform2f(simRes, curW, curH);
      gl.uniform1f(simTime, timeSec);
      gl.uniform1i(simModeLoc, simMode);
      gl.uniform4f(simBrush, brushVec[0], brushVec[1], brushVec[2], brushVec[3]);
      gl.uniform4f(simBrushCol, brushCol[0], brushCol[1], brushCol[2], brushCol[3]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      fboIdx = 1 - fboIdx;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      // 2. Composite [3D World -> FBO Cursor FX] atomically onto the shared WebGL2 viewport!
      lastFxPass = { kind: 'fbo', simMode, outFade };
      vp.setFxActive(true);
      vp.compositeNow();
      glDirty = true;
    },
    renderDark(timeSec, mx, my, glows, introAlpha = 1.0, cursorFade = 1.0, scrollNorm = 0.0) {
      if (vp.isLost()) return;
      for (let i = 0; i < 24; i++) glowArr[i] = (glows[i] || 0) * introAlpha;
      lastFxPass = { kind: 'dark', timeSec, mx, my, introAlpha, cursorFade, scrollNorm };
      vp.setFxActive(true);
      vp.compositeNow();
      glDirty = true;
    },
    renderThemeQuad(skin, timeSec, mx, my, fade, tideVec = null, angle = 0.78) {
      if (vp.isLost()) return false;
      const mode = GPU_QUAD_MODES[skin];
      if (!mode) return false;
      const active =
        fade > 0.005 || mode === 5 || mode === 7 || mode === 11 || mode === 12 ||
        (mode === 1 && tideVec && tideVec[3] > 0.005) ||
        (mode === 6 && tideVec && tideVec[2] > 0.004) ||
        (mode === 2 && tideVec && (tideVec[0] > 0.004 || tideVec[1] > 0.004));
      if (!active) {
        if (glDirty) {
          lastFxPass = { kind: 'none' };
          vp.setFxActive(false);
          glDirty = false;
          vp.compositeNow();
        }
        return true;
      }

      let scissored = false;
      let minX = 0, minY = 0, maxX = vp.cssW, maxY = vp.cssH;
      if (mode === 1) {
        const hasBand = fade > 0.005 && mx > -400;
        const hasPulse = tideVec && tideVec[3] > 0.005;
        if (hasBand || hasPulse) {
          scissored = true;
          minX = vp.cssW; minY = vp.cssH; maxX = 0; maxY = 0;
          if (hasBand) {
            minX = Math.min(minX, mx - 420); maxX = Math.max(maxX, mx + 420);
            minY = Math.min(minY, my - 175); maxY = Math.max(maxY, my + 175);
          }
          if (hasPulse) {
            const pr = tideVec[2] + 64;
            minX = Math.min(minX, tideVec[0] - pr); maxX = Math.max(maxX, tideVec[0] + pr);
            minY = Math.min(minY, tideVec[1] - pr); maxY = Math.max(maxY, tideVec[1] + pr);
          }
        }
      } else if (mode === 3) {
        scissored = true;
        minX = mx - 290; maxX = mx + 290; minY = my - 290; maxY = my + 290;
      } else if (mode === 6 && tideVec) {
        scissored = true;
        minX = tideVec[0] - 480; maxX = tideVec[0] + 480; minY = tideVec[1] - 480; maxY = tideVec[1] + 480;
      }

      if (scissored && (maxX <= 0 || maxY <= 0 || minX >= vp.cssW || minY >= vp.cssH)) {
        lastFxPass = { kind: 'none' };
        vp.setFxActive(false);
        glDirty = false;
        vp.compositeNow();
        return true;
      }

      lastFxPass = {
        kind: 'quad', mode, timeSec, mx, my, fade,
        tideVec: tideVec ? [tideVec[0], tideVec[1], tideVec[2], tideVec[3]] : null,
        angle, scissored, minX, minY, maxX, maxY,
      };
      vp.setFxActive(true);
      vp.compositeNow();
      glDirty = true;
      return true;
    },
  };
}

/** 2. Dynamic World-Space Environmental Canvas (z-index: -1) + Directional Photo Cast Shadows */
export function initCursorFX() {
  // Clean up any legacy cursor follower if ever present
  document.getElementById('abgCursorGlyph')?.remove();
  document.getElementById('abgCursorGlow')?.remove();

  let canvas = document.getElementById('abgAmbientCanvas');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'abgAmbientCanvas';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.prepend(canvas);
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  let starGL = null;
  const rebuildStarGL = () => {
    starGL = createStarfieldGL(rebuildStarGL);
    if (starGL && typeof resize === 'function') {
      starGL.resize(W, H, DPR);
    }
    document.body.classList.toggle('hk-gl-quilt', Boolean(starGL) && skinId() === 'helloKitty');
    document.body.classList.toggle('spider-gl-glass', Boolean(starGL) && skinId() === 'spiderMan');
    if (typeof kick === 'function') kick();
  };
  const isGlActive = () => Boolean(starGL && !starGL.isLost?.());
  let W = window.innerWidth, H = window.innerHeight, DPR = 1;
  starGL = createStarfieldGL(rebuildStarGL);
  document.body.classList.toggle('hk-gl-quilt', Boolean(starGL) && skinId() === 'helloKitty');
  document.body.classList.toggle('spider-gl-glass', Boolean(starGL) && skinId() === 'spiderMan');
  // Static 2D fallback starfield if WebGL is unavailable
  let fallbackStarsCanvas = null;
  function buildFallbackStars() {
    if (starGL) return;
    const fc = document.createElement('canvas');
    fc.width = Math.max(1, W); fc.height = Math.max(1, H);
    const fctx = fc.getContext('2d');
    if (!fctx) return;
    let s = 0x51a7f13d;
    const rand = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    for (let i = 0; i < 620; i++) {
      const x = rand() * W, y = rand() * H, r = rand() > 0.94 ? 1.5 : 0.85;
      fctx.fillStyle = `rgba(220, 236, 255, ${(0.25 + rand() * 0.55).toFixed(2)})`;
      fctx.beginPath(); fctx.arc(x, y, r, 0, Math.PI * 2); fctx.fill();
    }
    fallbackStarsCanvas = fc;
  }
  function resize() {
    W = window.visualViewport ? Math.round(window.visualViewport.width) : window.innerWidth;
    H = window.visualViewport ? Math.round(window.visualViewport.height) : window.innerHeight;
    DPR = Math.min(window.devicePixelRatio || 1, document.body.classList.contains('theme-3d-active') ? 1.0 : 1.5);
    canvas.width = Math.max(1, Math.round(W * DPR));
    canvas.height = Math.max(1, Math.round(H * DPR));
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    starGL?.resize(W, H, DPR);
    buildFallbackStars();
    if (skinId() === 'dark') requestAnimationFrame(renderFrame);
  }
  resize();
  window.addEventListener('resize', resize, { passive: true });
  window.visualViewport?.addEventListener('resize', resize, { passive: true });

  // Pointer & dynamic world-space state
  let mx = -999, my = -999, prevMx = -999, prevMy = -999;
  let vx = 0, vy = 0;
  let pointerInside = false;
  let lastMoveTime = 0;
  let raf = 0;
  let lastSkin = skinId();

  // Persistent per-theme world state (halted when settled -> 0% idle CPU)
  // Beach: calm realistic shoreline tide physics + smooth wave-shape morphing + physical sand displacement!
  const tide = {
    level: 0, vel: 0, target: 0, wet: 0,
    seed: Math.random() * 40, seedTarget: 0,
    focusX: 0.5, focusTargetX: 0.5, focusInit: false,
    lastSurgeAt: 0,
  };
  tide.seedTarget = tide.seed;
  // Hello Kitty: elastic plush quilt weight depression physics (sinks softly where cursor rests/presses, rebounds on exit)
  const quilt = { x: W * 0.5, y: H * 0.5, depth: 0, targetDepth: 0, radius: 118, init: false };
  // Tuxedo: subtle taut circular silk-cloth dimple (smooth, non-radiating, lighter than Hello Kitty)
  const tuxCloth = { x: W * 0.5, y: H * 0.5, depth: 0, targetDepth: 0, radius: 126, init: false };
  const sandMarks = [];      // Beach: displaced sand wake + sunlit rims (washed away when tide reaches them!)
  const creamSmears = [];    // Ice Cream: 2D sprinkles (plus fallback smears if WebGL unavailable)
  const creamDrips = [];     // Ice Cream: fallback 2D drips if WebGL unavailable
  const comicMarks = [];     // Comic Book: irregular velocity-stretched 45-deg Ben-Day halftone shadow shapes
  const inkStrokes = [];     // Manga: 26-bristle spring fude strokes
  const inkBleeds = [];      // Manga: fallback 2D bleed if WebGL unavailable
  const inkDrops = [];       // Manga: organic sumi-ink & vermilion hanko flick splatters
  // GPU Ping-Pong FBO state (Pastel watercolor bleed, Ice Cream gravity drips, Manga volume ink bleed)
  let fboFramesLeft = 0;
  let fboBrush = [0, 0, 0, 0];
  let fboCol = [0.95, 0.72, 0.86, 1];
  let tuxAngle = 0.78;
  let tuxTargetAngle = 0.78;
  let comicSpeedSmooth = 0;
  // Smooth animated intro envelopes (eliminates any instant 0->1 pop across all 16 themes!)
  let qFadeSmooth = 0;     // smooth ease-in AND ease-out for Synthwave CRT, Original, Tuxedo, Pistachio
  const fxPos = { x: -999, y: -999, init: false }; // smooth morphing cursor/tap center (prevents jumps on tap!)
  const synthPulses = [];  // Synthwave tap/click expanding CRT radial sync pulses
  let themeIntro = 0;      // 0->1 smooth theme-switch arrival envelope (Dark stars, Hello Kitty quilt, AriZona can, Pistachio)
  let gundamIntro = 0;     // 0->1 panoramic HUD boot-up expansion
  let brushIntro = 0;      // 0->1 soft brush touch-down ramp for FBO stains (Pastel, Ice Cream, Manga)
  // Persistent spring-coupled 26-hair fude calligraphy tuft
  const fudeHairs = Array.from({ length: 26 }, (_, i) => {
    const ring = i < 10 ? 0.35 : 0.95;
    const a = (i / 26) * Math.PI * 2;
    return {
      ox: Math.cos(a) * ring,
      oy: Math.sin(a) * ring,
      x: 0, y: 0, px: 0, py: 0,
      stiff: i < 10 ? 0.56 : 0.28 + (i % 5) * 0.04,
      weight: i < 10 ? 1.45 : 0.72 + (i % 3) * 0.26,
      ink: 1,
      init: false,
    };
  });
  const waterPools = [];     // Pastel: subdivided organic watercolor-on-paper pools with wet-edge pooling
  const hiVisPulses = [];    // Hi-Vis: crisp zero-blur tactical sonar rings & grid intersection locks
  const hiVisArrows = [];    // Hi-Vis: directional safety chevron arrows on sustained/fast directional sweeps
  const hiVisRun = { dist: 0, angle: 0, active: false, lastSpawnDist: 0 };
  const cbContours = [];     // Colorblind: Okabe-Ito safe contour rings & shape-coded field markers
  // AriZona: reactive cylindrical aluminum-can sheen physics
  const azCan = { x: 0.5, targetX: 0.5, slope: 0.14, targetSlope: 0.14, react: 0, phase: 0 };
  const hexCells = new Map();// Original: cascading hex Leyline cells
  // Spider: dynamic thrown spider webs & sticky mullion web-splats across skyscraper glass windows
  const spideyWebs = [];     // { ox, oy, tx, ty, sag, shoot, life, maxLife, thick, bridges: [...] }
  const spideySplats = [];   // { x, y, r, legs: [...], life, maxLife }
  let spideyDistAccum = 0;

  function pickSkyscraperAnchor(x, y, dirAngle, spreadRad = 1.15) {
    const a = dirAngle + (Math.random() - 0.5) * spreadRad;
    const dist = 115 + Math.random() * 165;
    let tx = x + Math.cos(a) * dist;
    let ty = y + Math.sin(a) * dist;
    // Snap 70% of web throws onto actual 128px skyscraper window mullions for physical realism!
    if (Math.random() < 0.72) {
      const scrollY = (window.scrollY || 0) * 0.12;
      tx = Math.round(tx / 128) * 128 + (Math.random() - 0.5) * 8;
      ty = Math.round((ty + scrollY) / 128) * 128 - scrollY + (Math.random() - 0.5) * 8;
    }
    tx = Math.max(8, Math.min(W - 8, tx));
    ty = Math.max(8, Math.min(H - 8, ty));
    return { tx, ty };
  }

  function addSpideySplat(x, y, scale = 1) {
    const legs = [];
    const count = 5 + Math.floor(Math.random() * 3);
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      legs.push({ ang, len: (7 + Math.random() * 11) * scale });
    }
    spideySplats.push({ x, y, r: (3.2 + Math.random() * 2.2) * scale, legs, life: 1, maxLife: 1 });
    if (spideySplats.length > 34) spideySplats.shift();
  }

  function throwSpiderWeb(ox, oy, tx, ty, thick = 1.35) {
    const sag = 8 + Math.random() * 18;
    const strand = { ox, oy, tx, ty, sag, shoot: 0.08, life: 1, thick };
    spideyWebs.push(strand);
    addSpideySplat(tx, ty, thick > 1.5 ? 1.15 : 0.85);
    if (spideyWebs.length > 42) spideyWebs.shift();
  }

  function spawnSpideyClickBurst(x, y) {
    if (fxMode() === 'off' || skinId() !== 'spiderMan') return;
    addSpideySplat(x, y, 1.35);
    const spokes = 6;
    const baseA = Math.random() * Math.PI * 2;
    for (let i = 0; i < spokes; i++) {
      const ang = baseA + (i / spokes) * Math.PI * 2 + (Math.random() - 0.5) * 0.22;
      const { tx, ty } = pickSkyscraperAnchor(x, y, ang, 0.3);
      throwSpiderWeb(x, y, tx, ty, 1.65);
    }
    ripples.push({ x, y, r: 10, maxR: 74, col: '#c41624', spideySense: true, life: 0.9 });
    kick();
  }
  const petals = [];         // AriZona / Pistachio / Tuxedo / Hello Kitty dynamic particles
  const ribbonPts = [];      // Hello Kitty: trailing blush silk ribbon
  const ripples = [];        // AriZona / Beach / Tuxedo expanding ripples
  const constGlow = CONSTELLATIONS.map(() => 0); // Dark: per-constellation brightness
  let darkScrollTarget = 0;
  let darkScrollSmooth = 0;
  let darkScrollEnergy = 0;
  let lastDarkVisibleKey = '';
  const darkScrollEl = document.querySelector('.main-container');
  function readDarkScrollPx() {
    return (window.scrollY || document.documentElement.scrollTop || 0) + (darkScrollEl?.scrollTop || 0);
  }
  function darkConstYNorm(rawY, scrollNorm) {
    let sy = (rawY - scrollNorm * 0.52) % DARK_SKY_PAGES;
    if (sy < 0) sy += DARK_SKY_PAGES;
    return sy;
  }
  const meteors = [];                            // Dark: occasional delicate shooting stars on brisk movement
  let activeConstIdx = -1;
  // Gundam: multi-era targeting suite (UC linear-seat servo + Wing ZERO predictive lead + SEED multi-lock + 00 aperture)
  const servo = { x: W * 0.5, y: H * 0.5, vx: 0, vy: 0, lock: 0, active: false, leadX: 0, leadY: 0, subLocks: [] };
  // Synthwave: rolling CRT static state
  let crtRoll = 0;
  let pastelHue = 320;
  let creamFlavorIdx = 0;
  // Lazy visible photo-tile rect cache (used ONLY on Gundam SEED Multi-Lock-On; zero work on other 15 themes!)
  const visibleFrameSet = new Set();
  let visibleFrameRects = [];
  let frameRectsDirty = true;
  let cachedRandMain = '#78eed5', cachedRandAcc = '#ff7956';
  let randColsDirty = true;
  let ctxHadContent = false;
  let pendingMove = false, pendingDx = 0, pendingDy = 0, pendingNow = 0;

  let frameIO = null;
  function bindGridObserver() {
    const grid = document.getElementById('all-tracks-wrapper') || document.getElementById('grid');
    if (!grid || grid._abgFxObserved) return;
    grid._abgFxObserved = true;
    if (!frameIO && typeof IntersectionObserver === 'function') {
      frameIO = new IntersectionObserver(
        entries => {
          for (const e of entries) {
            if (e.isIntersecting) visibleFrameSet.add(e.target);
            else visibleFrameSet.delete(e.target);
          }
          frameRectsDirty = true;
        },
        { rootMargin: '120px 0px' }
      );
    }
    const observeAll = () => {
      if (!frameIO) { frameRectsDirty = true; return; }
      for (const f of grid.querySelectorAll('.track, .frame')) {
        if (!f._abgIO) { f._abgIO = true; frameIO.observe(f); }
      }
      frameRectsDirty = true;
    };
    observeAll();
    new MutationObserver(observeAll).observe(grid, { childList: true, subtree: false });
  }
  let fxScrollingUntil = 0;
  let fxScrollResumeTimer = 0;
  const onAnyScroll = () => {
    frameRectsDirty = true;
    fxScrollingUntil = performance.now() + 150;
    if (skinId() === 'tuxedo' && tuxCloth.depth > 0.005) kick();
  };
  window.addEventListener('scroll', onAnyScroll, { passive: true });
  document.querySelector('.main-container')?.addEventListener('scroll', onAnyScroll, { passive: true });
  window.addEventListener('resize', () => { frameRectsDirty = true; }, { passive: true });

  function getVisibleFrameRects() {
    bindGridObserver();
    if (!frameRectsDirty) return visibleFrameRects;
    frameRectsDirty = false;
    const out = [];
    const source = frameIO && visibleFrameSet.size
      ? visibleFrameSet
      : document.querySelectorAll('#all-tracks-wrapper .track:not([hidden]), .control-card-group:not([hidden])');
    for (const f of source) {
      if (!f.isConnected || f.hidden) continue;
      const r = f.getBoundingClientRect();
      if (r.bottom < -40 || r.top > H + 40) continue;
      out.push({ el: f, left: r.left, top: r.top, cx: r.left + r.width * 0.5, cy: r.top + r.height * 0.5 });
    }
    visibleFrameRects = out;
    return out;
  }

  function hexKey(q, r) { return `${q},${r}`; }
  function pixelToHex(x, y, size) {
    const q = ((2 / 3) * x) / size;
    const r = ((-1 / 3) * x + (Math.sqrt(3) / 3) * y) / size;
    const s = -q - r;
    let rq = Math.round(q), rr = Math.round(r), rs = Math.round(s);
    const dq = Math.abs(rq - q), dr = Math.abs(rr - r), ds = Math.abs(rs - s);
    if (dq > dr && dq > ds) rq = -rr - rs;
    else if (dr > ds) rr = -rq - rs;
    return [rq, rr];
  }
  function hexToPixel(q, r, size) {
    return [size * 1.5 * q, size * Math.sqrt(3) * (r + q / 2)];
  }

  // Procedural paper-tooth hash in [0, 1] for authentic washi kasure dry-brush fiber skips
  function paperTooth(px, py) {
    const xi = Math.floor(px * 0.35), yi = Math.floor(py * 0.35);
    const n = Math.sin(xi * 127.1 + yi * 311.7) * 43758.5453;
    return n - Math.floor(n);
  }

  // Recursive midpoint polygon subdivision returning mutable per-vertex capillary creep speeds
  // so every edge bleeds organically & asymmetrically along paper fibers instead of uniform scaling!
  function makeWatercolorPoly(cx, cy, r, variance = 0.38, depth = 3, biasAngle = null) {
    let pts = [];
    const sides = 9;
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2 + (Math.random() - 0.5) * 0.28;
      const rr = r * (0.72 + Math.random() * 0.52);
      pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
    }
    let v = variance;
    for (let d = 0; d < depth; d++) {
      const next = [];
      for (let i = 0; i < pts.length; i++) {
        const p1 = pts[i], p2 = pts[(i + 1) % pts.length];
        next.push(p1);
        const mx0 = (p1[0] + p2[0]) * 0.5, my0 = (p1[1] + p2[1]) * 0.5;
        const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) || 1;
        const off = (Math.random() - 0.5) * v * len;
        next.push([mx0 + (off * -(p2[1] - p1[1])) / len, my0 + (off * (p2[0] - p1[0])) / len]);
      }
      pts = next;
      v *= 0.58;
    }
    // Assign each vertex an anisotropic outward wicking speed modulated by paper tooth + random capillary lobes
    const lobePhase = Math.random() * Math.PI * 2;
    const lobeFreq = 2 + Math.floor(Math.random() * 4);
    return pts.map(([px, py]) => {
      const dx0 = px - cx, dy0 = py - cy;
      const d = Math.hypot(dx0, dy0) || 1;
      const ang = Math.atan2(dy0, dx0);
      const lobe = 0.55 + 0.45 * Math.sin(ang * lobeFreq + lobePhase);
      const tooth = 0.4 + 0.9 * paperTooth(px, py);
      const dirBoost = biasAngle != null ? 1 + 0.45 * Math.max(0, Math.cos(ang - biasAngle)) : 1;
      const rate = (0.14 + Math.random() * 0.34) * lobe * tooth * dirBoost;
      return { x: px, y: py, nx: dx0 / d, ny: dy0 / d, rate };
    });
  }

  function hslToRgb01(h, s, l) {
    h = ((h % 360) + 360) % 360; s /= 100; l /= 100;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    let r = 0, g = 0, b = 0;
    if (h < 60) [r, g, b] = [c, x, 0];
    else if (h < 120) [r, g, b] = [x, c, 0];
    else if (h < 180) [r, g, b] = [0, c, x];
    else if (h < 240) [r, g, b] = [0, x, c];
    else if (h < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    return [r + m, g + m, b + m];
  }

  function onMoveSpawn(x, y, dx, dy, speed, now) {
    const skin = skinId();
    const angle = Math.atan2(dy, dx);
    const nx = -Math.sin(angle), ny = Math.cos(angle);

    if (skin === 'beach' && speed > 1.4) {
      // 1. Calm, gentle tide surge driven smoothly by fast movement (capped peacefully at ~34% screen height)
      if (speed > 6) {
        const boost = Math.min(0.065, (speed - 5) * 0.0018);
        tide.target = Math.min(0.34, tide.target + boost);
      }
      if (now - tide.lastSurgeAt > 1400 && speed > 11) {
        // Advance target smoothly instead of jumping tide.seed so shoreline morphs organically!
        tide.seedTarget += 0.9 + Math.random() * 1.6;
        tide.lastSurgeAt = now;
      }
      if (!tide.focusInit) {
        tide.focusX = x / Math.max(1, W);
        tide.focusTargetX = tide.focusX;
        tide.focusInit = true;
      } else {
        tide.focusTargetX = x / Math.max(1, W);
      }
      // 2. Physical sand displacement on the dry/damp beach above the current waterline!
      const hFromBottom = 1 - y / Math.max(1, H);
      if (hFromBottom > tide.level + 0.02) {
        const grains = [];
        for (let i = 0; i < 6; i++) {
          const side = i % 2 === 0 ? 1 : -1;
          const spread = 13 + Math.random() * 15;
          grains.push({
            ox: nx * side * spread + (Math.random() - 0.5) * 9,
            oy: ny * side * spread + (Math.random() - 0.5) * 9,
            r: 1.1 + Math.random() * 1.7,
            bright: Math.random() > 0.35,
          });
        }
        sandMarks.push({ x, y, nx, ny, angle, r: 15 + Math.min(13, speed * 0.35), life: 1, grains });
        if (sandMarks.length > 56) sandMarks.shift();
      }
    } else if (skin === 'iceCream' && speed > 1.2) {
      // GPU Ping-Pong FBO viscous gravity-dripping glossy cream stains (longest linger ~5.4s!) + 2D sprinkles
      const flavors = [
        { fill: '#ff82b2', hi: '#ffe3ee', shade: '#d95588', rgb: [1.0, 0.51, 0.70] },
        { fill: '#fff4cf', hi: '#ffffff', shade: '#dec37e', rgb: [1.0, 0.96, 0.82] },
        { fill: '#82ecc4', hi: '#e2fff2', shade: '#52ba94', rgb: [0.51, 0.93, 0.77] },
        { fill: '#ffb87a', hi: '#fff2e2', shade: '#d68848', rgb: [1.0, 0.72, 0.48] },
      ];
      creamFlavorIdx = (creamFlavorIdx + (speed > 18 ? 0.14 : 0.04)) % flavors.length;
      const fl = flavors[Math.floor(creamFlavorIdx)];
      const glOk = isGlActive();
      if (glOk) {
        brushIntro = Math.min(1, brushIntro + 0.28);
        const radNorm = Math.max(0.022, Math.min(0.048, (32 - speed * 0.26) / Math.max(300, H)));
        fboBrush = [x / Math.max(1, W), 1 - y / Math.max(1, H), radNorm, 0.84 * brushIntro];
        fboCol = [fl.rgb[0], fl.rgb[1], fl.rgb[2], 1.0];
        fboFramesLeft = Math.max(fboFramesLeft, 340);
      }
      const spr = [];
      if (Math.random() < 0.55) {
        const cols = ['#ff5a96', '#ffd428', '#44c8ff', '#9b6bff', '#58d68d'];
        for (let i = 0; i < 2; i++) {
          spr.push({
            ox: (Math.random() - 0.5) * 26, oy: (Math.random() - 0.5) * 26,
            rot: Math.random() * Math.PI, col: cols[Math.floor(Math.random() * cols.length)],
          });
        }
      }
      const w = Math.max(11, Math.min(28, 25 - speed * 0.22));
      creamSmears.push({ x, y, px: x - dx, py: y - dy, w, fill: fl.fill, hi: fl.hi, life: 1, spr });
      if (creamSmears.length > 76) creamSmears.shift();
      if (!glOk && Math.random() < (speed < 14 ? 0.42 : 0.18)) {
        creamDrips.push({
          x: x + (Math.random() - 0.5) * w * 0.7, y: y + w * 0.25, len: 2,
          maxLen: 26 + Math.random() * 56, vy: 0.22 + Math.random() * 0.34,
          w: Math.max(4.5, w * 0.36), fill: fl.fill, hi: fl.hi, shade: fl.shade, life: 1,
        });
        if (creamDrips.length > 40) creamDrips.shift();
      }
    } else if (skin === 'comicBook' && speed > 0.8) {
      // Comic Book Ben-Day halftone shadow grows dramatically on fast sweeps & stays compact when slow!
      comicSpeedSmooth += (speed - comicSpeedSmooth) * (speed > comicSpeedSmooth ? 0.30 : 0.14);
      const spNorm = Math.min(1, comicSpeedSmooth / 34);
      const baseR = 14 + spNorm * 72; // 14px tight dot cluster when slow -> 86px bold action splash when fast!
      comicMarks.push({
        x, y, angle,
        stretch: 1.12 + spNorm * 2.05,
        r: baseR,
        curR: baseR * 0.45, // pops outward dynamically on spawn!
        spNorm,
        ph1: Math.random() * Math.PI * 2,
        ph2: Math.random() * Math.PI * 2,
        life: 1,
      });
      if (comicMarks.length > 28) comicMarks.shift();
    } else if (skin === 'manga' && speed > 0.8) {
      // 26-bristle spring fude brush + GPU FBO volume-proportional capillary ink bleed!
      const spreadR = Math.max(4.5, Math.min(18, 17 - speed * 0.34));
      const pressure = Math.max(0.18, Math.min(1.0, 1.05 - speed * 0.028));
      const segs = [];
      for (const h of fudeHairs) {
        const tx = x + h.ox * spreadR;
        const ty = y + h.oy * spreadR;
        if (!h.init || Math.hypot(tx - h.x, ty - h.y) > 140) {
          h.x = h.px = tx; h.y = h.py = ty; h.ink = 1; h.init = true;
          continue;
        }
        h.px = h.x; h.py = h.y;
        h.x += (tx - h.x) * h.stiff;
        h.y += (ty - h.y) * h.stiff;
        h.ink = speed < 6 ? Math.min(1, h.ink + 0.08) : Math.max(0.14, h.ink - 0.018);
        const tooth = paperTooth(h.x, h.y);
        if (pressure * h.ink + 0.14 > tooth * 0.72) {
          segs.push([h.px, h.py, h.x, h.y, h.weight * (0.55 + pressure * 0.9), h.ink]);
        }
      }
      if (segs.length) {
        const avgInk = segs.reduce((s, g) => s + g[5], 0) / segs.length;
        const inkLoad = Math.min(1.3, pressure * avgInk * (segs.length / 22));
        inkStrokes.push({ cx: x, cy: y, r: spreadR * 1.15, pressure, inkLoad, segs, life: 1 });
        if (inkStrokes.length > 92) inkStrokes.shift();

        if (isGlActive() && inkLoad > 0.28) {
          brushIntro = Math.min(1, brushIntro + 0.28);
          const radNorm = Math.max(0.010, (spreadR * (0.9 + inkLoad * 0.9)) / Math.max(300, H));
          fboBrush = [x / Math.max(1, W), 1 - y / Math.max(1, H), radNorm, Math.min(0.88, inkLoad * 0.72) * brushIntro];
          fboCol = [0.09, 0.09, 0.11, 1.0];
          fboFramesLeft = Math.max(fboFramesLeft, 260);
        } else if (!isGlActive() && inkLoad > 0.34 && Math.random() < 0.6) {
          inkBleeds.push({
            cx: x, cy: y, load: inkLoad, creep: 0.35 + inkLoad * 0.85,
            poly: makeWatercolorPoly(x, y, 8 + inkLoad * 16, 0.42, 3, angle), life: 1,
          });
          if (inkBleeds.length > 42) inkBleeds.shift();
        }
      }

      if (speed > 15 && Math.random() < 0.52) {
        const drops = 1 + (speed > 28 ? 2 : 1);
        for (let i = 0; i < drops; i++) {
          const a = angle + (Math.random() - 0.5) * 0.85;
          const v = 0.8 + Math.random() * Math.min(3.4, speed * 0.1);
          const baseR = 1.1 + Math.random() * 2.8;
          inkDrops.push({
            x: x + (Math.random() - 0.5) * 14, y: y + (Math.random() - 0.5) * 14,
            vx: Math.cos(a) * v, vy: Math.sin(a) * v,
            r: baseR, maxR: baseR * (1.45 + Math.random() * 0.5),
            red: Math.random() < 0.14, life: 1,
          });
        }
        if (inkDrops.length > 48) inkDrops.splice(0, inkDrops.length - 48);
      }
    } else if (skin === 'pastel' && speed > 1.3) {
      // GPU Ping-Pong FBO realistic watercolor-on-paper bleed (zero circular spotlight!)
      pastelHue = (pastelHue + 4.5 + speed * 0.14) % 360;
      const rgb = hslToRgb01(pastelHue, 78, 76);
      if (isGlActive()) {
        brushIntro = Math.min(1, brushIntro + 0.28);
        const radNorm = Math.max(0.022, Math.min(0.056, (34 + 140 / Math.max(8, speed)) / Math.max(300, H)));
        fboBrush = [x / Math.max(1, W), 1 - y / Math.max(1, H), radNorm, 0.64 * brushIntro];
        fboCol = [rgb[0], rgb[1], rgb[2], 1.0];
        fboFramesLeft = Math.max(fboFramesLeft, 210);
      } else {
        const baseR = 22 + Math.min(24, 180 / Math.max(8, speed)) + Math.random() * 14;
        const layers = [
          makeWatercolorPoly(x, y, baseR, 0.42, 3, angle),
          makeWatercolorPoly(x + (Math.random() - 0.5) * 9, y + (Math.random() - 0.5) * 9, baseR * 0.88, 0.40, 3, angle + 0.7),
        ];
        waterPools.push({ cx: x, cy: y, hue: pastelHue, layers, life: 1 });
        if (waterPools.length > 28) waterPools.shift();
      }
    } else if (skin === 'hiVis' && speed > 1.2) {
      // Track sustained directional sweep distance & brisk speed -> fire crisp directional chevron arrows!
      const aligned = hiVisRun.active && Math.cos(angle - hiVisRun.angle) > 0.72;
      if (aligned) {
        hiVisRun.dist += speed;
        hiVisRun.angle += (((angle - hiVisRun.angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * 0.25;
      } else {
        hiVisRun.dist = speed;
        hiVisRun.angle = angle;
        hiVisRun.lastSpawnDist = 0;
        hiVisRun.active = true;
      }
      // Spawn bold directional safety arrows once moving >52px in one direction OR brisk speed (>13px/frame)
      if ((hiVisRun.dist > 52 && hiVisRun.dist - hiVisRun.lastSpawnDist > 34) || (speed > 13 && hiVisRun.dist - hiVisRun.lastSpawnDist > 26)) {
        hiVisRun.lastSpawnDist = hiVisRun.dist;
        hiVisArrows.push({
          x, y, angle: hiVisRun.angle,
          vx: Math.cos(hiVisRun.angle) * (1.8 + Math.min(3.0, speed * 0.12)),
          vy: Math.sin(hiVisRun.angle) * (1.8 + Math.min(3.0, speed * 0.12)),
          scale: 0.85 + Math.min(0.65, speed / 28),
          life: 1,
        });
        if (hiVisArrows.length > 26) hiVisArrows.shift();
      }
      // Snap subtle grid intersection pulse too
      const gx = Math.round(x / 56) * 56, gy = Math.round(y / 56) * 56;
      const last = hiVisPulses[hiVisPulses.length - 1];
      if (!last || last.gx !== gx || last.gy !== gy) {
        hiVisPulses.push({ gx, gy, r: 10, maxR: 64, life: 1 });
        if (hiVisPulses.length > 12) hiVisPulses.shift();
      }
    } else if (skin === 'colorblind' && speed > 2) {
      // Okabe-Ito colorblind-safe contour rings + redundant shape-coded field markers
      const gx = Math.round(x / 64) * 64, gy = Math.round(y / 64) * 64;
      const last = cbContours[cbContours.length - 1];
      if (!last || last.gx !== gx || last.gy !== gy) {
        const idx = Math.abs((gx / 64) * 3 + (gy / 64) * 7) % 3;
        cbContours.push({ gx, gy, r: 8, maxR: 62, idx, life: 1 });
        if (cbContours.length > 16) cbContours.shift();
      }
    } else if (skin === 'original') {
      const [hq, hr] = pixelToHex(x, y, 34);
      hexCells.set(hexKey(hq, hr), { q: hq, r: hr, life: 1, coral: Math.random() < 0.25 });
      const nbrs = [[1,0],[-1,0],[0,1],[0,-1],[1,-1],[-1,1]];
      const pick = nbrs[Math.floor(Math.random() * nbrs.length)];
      const nk = hexKey(hq + pick[0], hr + pick[1]);
      if (!hexCells.has(nk)) hexCells.set(nk, { q: hq + pick[0], r: hr + pick[1], life: 0.58, coral: false });
    } else if (skin === 'arizonaTea' && speed > 1.2) {
      // Reactive cylindrical aluminum-can sheen rolls & tilts smoothly with cursor motion!
      azCan.targetX = x / Math.max(1, W);
      azCan.targetSlope = Math.max(-0.42, Math.min(0.42, (dx * 0.018) + (y / Math.max(1, H) - 0.5) * 0.32));
      azCan.react = Math.min(1.0, azCan.react + Math.min(0.32, speed * 0.022));
      azCan.phase += speed * 0.008;
      if (speed > 2 && Math.random() < 0.45) {
        petals.push({
          kind: 'sakura', x: x + (Math.random() - 0.5) * 28, y: y + (Math.random() - 0.5) * 28,
          vx: dx * 0.04 + (Math.random() - 0.5) * 0.7, vy: dy * 0.03 + 0.35 + Math.random() * 0.4,
          rot: Math.random() * Math.PI * 2, vr: (Math.random() - 0.5) * 0.07,
          s: 5 + Math.random() * 4.5, life: 1,
        });
      }
      if (speed > 2 && Math.random() < 0.22) {
        ripples.push({ x, y, r: 8, maxR: 78 + Math.random() * 44, col: Math.random() < 0.5 ? '#d49b2a' : '#5ec6b6', life: 1 });
      }
    } else if (skin === 'nierAutomata' && speed > 1.5) {
      // YoRHa HUD tactical coordinate ticks & micro-reticle pulse
      if (Math.random() < 0.34) {
        ripples.push({ x, y, r: 6, maxR: 48, col: '#b84a39', diamond: true, life: 0.85 });
      }
      if (Math.random() < 0.45) {
        petals.push({
          kind: 'yorhaTick', x: x + (Math.random() - 0.5) * 34, y: y + (Math.random() - 0.5) * 34,
          vx: (Math.random() - 0.5) * 0.4, vy: -0.3 - Math.random() * 0.3,
          rot: 0, vr: 0, s: 4 + Math.random() * 5, life: 0.9,
        });
      }
    } else if (skin === 'evangelion01' && speed > 1.5) {
      // EVA-01 expanding octagonal amber AT-Field ripple rings + NERV hex cell pings
      const [hq, hr] = pixelToHex(x, y, 36);
      hexCells.set(hexKey(hq, hr), { q: hq, r: hr, life: 1, coral: Math.random() < 0.35 });
      if (Math.random() < 0.28) {
        ripples.push({ x, y, r: 8, maxR: 86 + Math.random() * 34, col: '#ff8c1a', oct: true, life: 1 });
      }
    } else if (skin === 'spiderMan' && speed > 1.2) {
      // Spider: dynamically throw sticky silk webs across the skyscraper window facade as you move!
      spideyDistAccum += speed;
      if (spideyDistAccum >= 36) {
        spideyDistAccum = 0;
        const shots = speed > 15 ? 2 : 1;
        for (let k = 0; k < shots; k++) {
          const castAngle = k === 0
            ? angle + (Math.random() > 0.5 ? 0.55 : -0.55)
            : angle + Math.PI + (Math.random() - 0.5) * 1.1;
          const { tx, ty } = pickSkyscraperAnchor(x, y, castAngle, 1.3);
          throwSpiderWeb(x, y, tx, ty, speed > 14 ? 1.6 : 1.3);
        }
      }
      if (speed > 16 && Math.random() < 0.25) {
        ripples.push({ x, y, r: 10, maxR: 58, col: '#c41624', spideySense: true, life: 0.8 });
      }
    } else if (skin === 'default' && speed > 2) {
      // Pistachio: breeze-stirred dappled sunlight + leaf-shadow flecks
      if (Math.random() < 0.55) {
        petals.push({
          kind: 'komorebi', x: x + (Math.random() - 0.5) * 60, y: y + (Math.random() - 0.5) * 60,
          vx: dx * 0.025 + (Math.random() - 0.5) * 0.3, vy: dy * 0.025 + (Math.random() - 0.5) * 0.3,
          rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.02,
          s: 20 + Math.random() * 24, warm: Math.random() > 0.3, life: 1,
        });
      }
    } else if (skin === 'tuxedo') {
      if (!tuxCloth.init) { tuxCloth.x = x; tuxCloth.y = y; tuxCloth.init = true; }
      tuxCloth.targetDepth = 1.0;
      if (speed > 2) {
        if (Math.random() < 0.42) {
          petals.push({
            kind: 'goldMote', x: x + (Math.random() - 0.5) * 34, y: y + (Math.random() - 0.5) * 34,
            vx: dx * 0.02 + (Math.random() - 0.5) * 0.25, vy: -0.25 + (Math.random() - 0.5) * 0.2,
            rot: angle, vr: 0.02, s: 2.2 + Math.random() * 2.5, life: 1,
          });
        }
      }
    } else if (skin === 'helloKitty') {
      if (!quilt.init) { quilt.x = x; quilt.y = y; quilt.init = true; }
      // Pressing slowly or resting sinks slightly deeper like real weight on a plush quilt!
      quilt.targetDepth = Math.min(1.0, 0.72 + Math.max(0, 1 - speed / 28) * 0.28);
      if (speed > 1.4) {
        ribbonPts.push({ x, y, life: 1 });
        if (ribbonPts.length > 22) ribbonPts.shift();
      }
      if (speed > 1.8 && Math.random() < 0.62) {
        const spCols = ['#ff2e88', '#ffd22b', '#38c4ff', '#ffffff'];
        petals.push({
          kind: 'sparkle',
          x: x + (Math.random() - 0.5) * 36,
          y: y + (Math.random() - 0.5) * 36,
          vx: (Math.random() - 0.5) * 0.7,
          vy: -0.55 - Math.random() * 0.55,
          rot: Math.random() * Math.PI * 0.5,
          vr: 0.035 + Math.random() * 0.03,
          s: 6.8 + Math.random() * 6.5,
          col: spCols[Math.floor(Math.random() * spCols.length)],
          life: 1,
        });
      }
    } else if (skin === 'dark') {
      // Jump dynamically to whichever visible parallax sky constellation is nearest + rare shooting star on brisk sweep
      const scrollNorm = darkScrollSmooth / Math.max(1, H);
      let best = 0, bestD = Infinity;
      for (let i = 0; i < CONSTELLATIONS.length; i++) {
        const c = CONSTELLATIONS[i];
        let sx = 0, sy = 0, visCount = 0;
        for (const p of c.pts) {
          const py = darkConstYNorm(p[1], scrollNorm);
          if (py <= 1.08) { sx += p[0] * W; sy += py * H; visCount++; }
        }
        if (!visCount) continue;
        sx /= visCount; sy /= visCount;
        const d = Math.hypot(sx - x, sy - y);
        if (d < bestD) { bestD = d; best = i; }
      }
      activeConstIdx = best;
      if (speed > 28 && meteors.length < 2 && Math.random() < 0.06) {
        const ma = Math.PI * (0.15 + Math.random() * 0.22);
        meteors.push({ x: Math.random() * W * 0.75, y: Math.random() * H * 0.45, vx: Math.cos(ma) * 11, vy: Math.sin(ma) * 11, life: 1 });
      }
    } else if (skin === 'gundam') {
      if (!servo.active) {
        servo.x = x + 65; servo.y = y - 45;
        servo.active = true;
      }
      // Wing ZERO predictive lead vector ahead of current cursor velocity
      servo.leadX = x + Math.max(-130, Math.min(130, dx * 4.8));
      servo.leadY = y + Math.max(-130, Math.min(130, dy * 4.8));
      // SEED Multi-Lock-On: acquire up to 4 nearby photo frame corners from cached visible rects (0 layout reads!)
      const locks = [];
      const vis = getVisibleFrameRects();
      for (let i = 0; i < vis.length; i++) {
        const fr = vis[i];
        const d = Math.hypot(fr.cx - x, fr.cy - y);
        if (d < 340) locks.push({ x: fr.left - 8, y: fr.top - 8, r: 10, d, locked: d < 180 });
      }
      locks.sort((a, b) => a.d - b.d);
      servo.subLocks = locks.slice(0, 4);
    }

    if (petals.length > 48) petals.splice(0, petals.length - 48);
    if (ripples.length > 18) ripples.splice(0, ripples.length - 18);
    lastMoveTime = now;
  }

  let lastFx3DRenderMs = 0;
  function renderFrame(now) {
    raf = 0;
    if (document.hidden) return;
    const skinNow = skinId();
    // Yield 100% main thread during active scrolling (except Dark's scroll constellation parallax)
    if (now < fxScrollingUntil && skinNow !== 'dark' && !pendingMove) {
      if (!fxScrollResumeTimer) {
        fxScrollResumeTimer = setTimeout(() => {
          fxScrollResumeTimer = 0;
          kick();
        }, 160);
      }
      return;
    }
    if (document.body.classList.contains('theme-3d-active') && !pendingMove && (now - lastFx3DRenderMs) < 31) {
      if (!fxScrollResumeTimer) {
        fxScrollResumeTimer = setTimeout(() => {
          fxScrollResumeTimer = 0;
          kick();
        }, 32);
      }
      return;
    }
    lastFx3DRenderMs = now;
    const is3DActive = document.body.classList.contains('theme-3d-active');
    const glActive = isGlActive();
    const mode = fxMode();
    const skin = skinId();
    if (skin !== lastSkin) {
      lastSkin = skin;
      document.body.classList.toggle('hk-gl-quilt', glActive && skin === 'helloKitty');
      document.body.classList.toggle('spider-gl-glass', glActive && skin === 'spiderMan');
      randColsDirty = true;
      tide.level = 0; tide.vel = 0; tide.target = 0; tide.wet = 0; tide.seedTarget = tide.seed; tide.focusInit = false;
      quilt.depth = 0; quilt.targetDepth = 0; quilt.init = false;
      tuxCloth.depth = 0; tuxCloth.targetDepth = 0; tuxCloth.init = false;
      sandMarks.length = 0; creamSmears.length = 0; creamDrips.length = 0; comicMarks.length = 0;
      inkStrokes.length = 0; inkBleeds.length = 0; inkDrops.length = 0; waterPools.length = 0;
      hiVisPulses.length = 0; hiVisArrows.length = 0; hiVisRun.active = false;
      cbContours.length = 0; hexCells.clear(); synthPulses.length = 0;
      fboFramesLeft = 0; fboBrush = [0, 0, 0, 0];
      qFadeSmooth = 0; themeIntro = 0; gundamIntro = 0; brushIntro = 0;
      fxPos.init = false;
      if (GPU_FBO_MODES[skin]) starGL?.clearFbo();
      else { starGL?.releaseFbos(); starGL?.clear(); }
      for (const h of fudeHairs) h.init = false;
      petals.length = 0; ribbonPts.length = 0; ripples.length = 0;
      spideyWebs.length = 0; spideySplats.length = 0; spideyDistAccum = 0;
      servo.active = false;
      if (ctxHadContent) { ctx.clearRect(0, 0, W, H); ctxHadContent = false; }
    }

    if (mode === 'off') {
      document.body.classList.remove('hk-gl-quilt');
      document.body.classList.remove('spider-gl-glass');
      pendingMove = false; pendingDx = 0; pendingDy = 0;
      if (ctxHadContent) { ctx.clearRect(0, 0, W, H); ctxHadContent = false; }
      starGL?.clear();
      return;
    }

    if (pendingMove) {
      const dx = pendingDx, dy = pendingDy;
      pendingDx = 0; pendingDy = 0; pendingMove = false;
      onMoveSpawn(mx, my, dx, dy, Math.hypot(dx, dy), pendingNow || now);
    }

    const need2D =
      skin === 'dark' || skin === 'gundam' || skin === 'comicBook' || skin === 'hiVis' ||
      skin === 'colorblind' || skin === 'random' ||
      (skin === 'synthwave' && (!glActive || synthPulses.length > 0)) ||
      (skin === 'beach' && sandMarks.length > 0) ||
      (skin === 'iceCream' && (creamSmears.length > 0 || creamDrips.length > 0)) ||
      (skin === 'manga' && (inkStrokes.length > 0 || inkBleeds.length > 0 || inkDrops.length > 0)) ||
      (skin === 'pastel' && waterPools.length > 0) ||
      (skin === 'original' && hexCells.size > 0) ||
      (skin === 'spiderMan' && (spideyWebs.length > 0 || spideySplats.length > 0 || ripples.length > 0)) ||
      ((skin === 'default' || skin === 'arizonaTea' || skin === 'tuxedo' || skin === 'helloKitty' || skin === 'nierAutomata' || skin === 'evangelion01') &&
        (petals.length > 0 || ripples.length > 0 || ribbonPts.length > 1 || hexCells.size > 0 ||
          (skin === 'nierAutomata' && qFadeSmooth > 0.04) ||
          (skin === 'helloKitty' && quilt.depth > 0.02 && (is3DActive || !glActive)) ||
          (!glActive && qFadeSmooth > 0.02)));
    if (ctxHadContent || need2D) {
      ctx.clearRect(0, 0, W, H);
      ctxHadContent = need2D;
    }

    const idleMs = now - lastMoveTime;
    let keepRunning = false;

    // Update CALM Beach shallow-water shoreline physics (serene gentle surge + smooth wave-shape & tongue morphing)
    let beachVec = null;
    if (skin === 'beach') {
      const idleRest = pointerInside && idleMs < 1800 ? 0.055 + 0.015 * Math.sin(now * 0.001 + tide.seed) : 0;
      tide.target = Math.max(idleRest, tide.target * (idleMs > 220 ? 0.984 : 0.995));
      const accel = (tide.target - tide.level) * 0.032;
      tide.vel = tide.vel * 0.88 + accel;
      tide.level = Math.max(0, Math.min(0.38, tide.level + tide.vel));
      if (tide.level > tide.wet) tide.wet = tide.level;
      else tide.wet = Math.max(tide.level, tide.wet - 0.0010);
      if (tide.vel < -0.001) tide.seedTarget += 0.005;
      // Smoothly morph shoreline seed & horizontal surge tongue so tapping anywhere glides fluidly (ZERO jumps!)
      if (pointerInside && mx >= 0) {
        const tx = Math.max(0, Math.min(1, mx / Math.max(1, W)));
        if (!tide.focusInit) { tide.focusX = tx; tide.focusTargetX = tx; tide.focusInit = true; }
        else tide.focusTargetX = tx;
      }
      tide.seed += (tide.seedTarget - tide.seed) * 0.035;
      tide.focusX += (tide.focusTargetX - tide.focusX) * 0.065;
      beachVec = [tide.level, tide.wet, tide.vel * 14, tide.seed];
      const morphing = (tide.level > 0.005 || tide.wet > 0.005) &&
        (Math.abs(tide.seedTarget - tide.seed) > 0.004 || Math.abs(tide.focusTargetX - tide.focusX) > 0.002);
      if (tide.level > 0.005 || tide.wet > 0.005 || morphing) keepRunning = true;
    }

    // Smoothly update Tuxedo's non-radiating circular silk-cloth dimple & coherent overhead studio lamp vector
    let quadVec = beachVec;
    if (skin === 'tuxedo') {
      const targetD = pointerInside && idleMs < 1800 ? 1.0 : 0;
      tuxCloth.depth += (targetD - tuxCloth.depth) * (targetD > tuxCloth.depth ? 0.14 : 0.075);
      if (pointerInside) {
        if (!tuxCloth.init) { tuxCloth.x = mx; tuxCloth.y = my; tuxCloth.init = true; }
        tuxCloth.x += (mx - tuxCloth.x) * 0.24;
        tuxCloth.y += (my - tuxCloth.y) * 0.24;
      }
      // Coherent studio lamp anchored softly above-center-left so shadow & highlight rotate naturally as you press across the page
      tuxTargetAngle = Math.atan2(H * 0.14 - tuxCloth.y, W * 0.36 - tuxCloth.x);
      let diff = ((tuxTargetAngle - tuxAngle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      tuxAngle += diff * 0.12;
      const moving = pointerInside && (Math.hypot(mx - tuxCloth.x, my - tuxCloth.y) > 0.5 || Math.abs(targetD - tuxCloth.depth) > 0.005);
      const releasing = tuxCloth.depth > 0.005 && targetD === 0;
      if (moving || releasing || (pointerInside && idleMs < 1800)) keepRunning = true;
      const isTrueTux = (document.body.dataset.plate || '') === 'tuxedo' && !is3DActive;
      const texScrollY = isTrueTux ? (window.scrollY * (mode === 'subtle' ? 0.08 : 0.15)) : -1.0;
      quadVec = [tuxCloth.x, tuxCloth.y, tuxCloth.depth, texScrollY];
    }

    // Update Hello Kitty plush quilt elastic weight depression (follows cursor smoothly, rebounds like memory foam on exit)
    if (skin === 'helloKitty') {
      const targetD = pointerInside ? (idleMs < 2600 ? Math.max(0.75, quilt.targetDepth) : 0.85) : 0;
      quilt.depth += (targetD - quilt.depth) * (targetD > quilt.depth ? 0.14 : 0.08);
      if (pointerInside) {
        quilt.x += (mx - quilt.x) * 0.22;
        quilt.y += (my - quilt.y) * 0.22;
      }
      const moving = pointerInside && (Math.hypot(mx - quilt.x, my - quilt.y) > 0.5 || Math.abs(targetD - quilt.depth) > 0.005);
      const rebounding = !pointerInside && quilt.depth > 0.005;
      if (moving || rebounding) keepRunning = true;
      quadVec = [quilt.x, quilt.y, quilt.depth, quilt.radius];
    }

    // Advance Synthwave radial CRT pixel-glitch pulses (latest drives GPU shader distortion; any older overlapping pulses render subtly in 2D)
    if (skin === 'synthwave' && synthPulses.length > 0) {
      for (let i = synthPulses.length - 1; i >= 0; i--) {
        const sp = synthPulses[i];
        sp.life -= 0.020;
        sp.r += (sp.maxR - sp.r) * 0.088;
        if (sp.life <= 0) synthPulses.splice(i, 1);
        else keepRunning = true;
      }
      if (synthPulses.length > 0) {
        const lead = synthPulses[synthPulses.length - 1];
        quadVec = [lead.x, lead.y, lead.r, lead.life];
      }
    }

    // Update AriZona reactive cylindrical aluminum-can sheen physics
    if (skin === 'arizonaTea') {
      azCan.x += (azCan.targetX - azCan.x) * 0.14;
      azCan.slope += (azCan.targetSlope - azCan.slope) * 0.12;
      azCan.react *= idleMs > 120 ? 0.94 : 0.975;
      if (azCan.react > 0.015 || Math.abs(azCan.targetX - azCan.x) > 0.002) keepRunning = true;
      quadVec = [azCan.x, azCan.slope, azCan.react, azCan.phase];
    }

    // Smooth animated intro envelopes (snappy arrival so cursor FX respond immediately on desktop & mobile!)
    if (themeIntro < 1) {
      themeIntro = Math.min(1, themeIntro + (skin === 'dark' ? 0.08 : 0.16));
      if (themeIntro < 1) keepRunning = true;
    }
    const qTarget = pointerInside && idleMs < 1100 ? 1 : 0;
    qFadeSmooth += (qTarget - qFadeSmooth) * (qTarget > qFadeSmooth ? 0.28 : (is3DActive ? 0.09 : 0.06));
    if (Math.abs(qTarget - qFadeSmooth) > 0.004) keepRunning = true;
    if (idleMs > 300) brushIntro *= 0.85;

    // Smoothly morph shared cursor/tap center so tapping around glides fluidly across Synthwave, Original, Pistachio, Dark, Hi-Vis & Random!
    if (mx >= 0) {
      if (!fxPos.init || (qFadeSmooth < 0.04 && skin !== 'dark')) {
        fxPos.x = mx; fxPos.y = my; fxPos.init = true;
      } else {
        fxPos.x += (mx - fxPos.x) * 0.16;
        fxPos.y += (my - fxPos.y) * 0.16;
        if ((pointerInside || qFadeSmooth > 0.005) &&
            ['synthwave', 'original', 'default', 'dark', 'hiVis', 'random'].includes(skin) &&
            Math.hypot(mx - fxPos.x, my - fxPos.y) > 0.6) {
          keepRunning = true;
        }
      }
    }

    // Dispatch GPU WebGL Engine:
    //  - Ping-Pong FBO Fluid/Stain/Drip Solver for Pastel (watercolor), Ice Cream (gravity drips), Manga (ink bleed)
    //  - Pure Physical Shaders (zero circular spotlights!) for Synthwave, Beach, Original, AriZona, Tuxedo, Pistachio, Hello Kitty
    // Keep smoothed (fxPos.x, fxPos.y) during outro so Synthwave CRT scan wave, Original hex wave,
    // Pistachio breeze & Dark cursor glow smoothly glide between taps and fade out IN PLACE!
    const fxX = fxPos.init ? fxPos.x : -999;
    const fxY = fxPos.init ? fxPos.y : -999;
    const audioPlaying = visualBus.audio.isPlaying;
    const audioBoost = audioPlaying ? (visualBus.audio.low * 0.32 + visualBus.audio.beatPulse * 0.28) : 0;
    if (glActive && GPU_FBO_MODES[skin]) {
      if (fboFramesLeft > 0 || fboBrush[3] > 0.001) {
        const fboOutFade = fboFramesLeft > 28 ? 1.0 : Math.max(0, fboFramesLeft / 28);
        starGL.stepAndRenderFbo(GPU_FBO_MODES[skin], now * 0.001, fboBrush, fboCol, fboOutFade);
        fboBrush = [0, 0, 0, 0];
        if (fboFramesLeft > 0) {
          fboFramesLeft--;
          if (fboFramesLeft === 0) starGL.clearFbo();
          else keepRunning = true;
        }
      }
    } else if (glActive && is3DActive && (skin === 'helloKitty' || skin === 'spiderMan')) {
      // Only skip the two opaque full-screen flat WebGL1 backdrops whose 3D worlds replace them;
      // ALL transparent cursor-overlay GPU shaders (Synthwave CRT static/glitch, Beach ocean swash,
      // Original hex Leyline, AriZona aluminum sheen, Tuxedo silk dimple, Pistachio komorebi)
      // stay 100% live on #abgStarfieldGL (z:2) above the 3D world (z:1)!
      if (!starGL._clearedFor3D) {
        starGL.clear();
        starGL._clearedFor3D = true;
      }
    } else if (glActive && GPU_QUAD_MODES[skin]) {
      starGL._clearedFor3D = false;
      const baseFade = (skin === 'helloKitty' || skin === 'arizonaTea' || skin === 'tuxedo' || skin === 'spiderMan')
        ? themeIntro
        : Math.min(1, Math.max(qFadeSmooth, audioPlaying && (skin === 'default' || skin === 'synthwave') ? 0.35 + audioBoost : 0) * themeIntro);
      const qx = skin === 'beach' ? tide.focusX * W : (fxX >= 0 ? fxX : W * 0.5);
      const qy = fxY >= 0 ? fxY : H * 0.5;
      if (skin === 'spiderMan') {
        const scrollPx = (window.scrollY || 0) * 0.12;
        quadVec = [qFadeSmooth, scrollPx, audioBoost, 0];
      }
      starGL.renderThemeQuad(skin, now * 0.001, qx, qy, baseFade, quadVec, tuxAngle);
      if (qFadeSmooth > 0.005 && skin !== 'helloKitty' && skin !== 'arizonaTea' && skin !== 'tuxedo') keepRunning = true;
    } else if (glActive && skin !== 'dark') {
      starGL.clear();
    }

    if (skin === 'dark') {
      // Whole-wall GPU WebGL 1,400+ depth-parallax starfield + scrolling cosmic nebula + 24 real constellations!
      darkScrollTarget = readDarkScrollPx();
      const scrollDelta = darkScrollTarget - darkScrollSmooth;
      if (Math.abs(scrollDelta) > 0.25) {
        darkScrollSmooth += scrollDelta * 0.16;
        darkScrollEnergy = Math.min(1, darkScrollEnergy + Math.min(0.35, Math.abs(scrollDelta) / 140));
        keepRunning = true;
      } else {
        darkScrollSmooth = darkScrollTarget;
        darkScrollEnergy *= 0.92;
        if (darkScrollEnergy > 0.015) keepRunning = true;
      }
      const scrollNorm = darkScrollSmooth / Math.max(1, H);

      let nearest1 = -1, nearest2 = -1, d1 = Infinity, d2 = Infinity;
      const visibleNames = [];
      const constCentroids = new Array(CONSTELLATIONS.length);
      for (let i = 0; i < CONSTELLATIONS.length; i++) {
        const c = CONSTELLATIONS[i];
        let sx = 0, sy = 0, inView = 0;
        for (const p of c.pts) {
          const py = darkConstYNorm(p[1], scrollNorm);
          if (py >= -0.04 && py <= 1.04) {
            sx += p[0] * W;
            sy += py * H;
            inView++;
          }
        }
        if (inView >= Math.ceil(c.pts.length * 0.5)) {
          sx /= inView; sy /= inView;
          constCentroids[i] = { sx, sy, syNorm: sy / Math.max(1, H) };
          visibleNames.push(c.name);
          if (pointerInside) {
            const d = Math.hypot(sx - mx, sy - my);
            if (d < d1) { d2 = d1; nearest2 = nearest1; d1 = d; nearest1 = i; }
            else if (d < d2) { d2 = d; nearest2 = i; }
          }
        }
      }
      const visKey = visibleNames.join(',');
      if (visKey !== lastDarkVisibleKey) {
        lastDarkVisibleKey = visKey;
        const glEl = document.getElementById('abgStarfieldGL');
        if (glEl) {
          glEl.dataset.skyScroll = scrollNorm.toFixed(3);
          glEl.dataset.visibleConstellations = visKey;
        }
      }

      for (let i = 0; i < CONSTELLATIONS.length; i++) {
        let target = 0;
        const cent = constCentroids[i];
        if (cent) {
          if (pointerInside && idleMs < 3800) {
            if (i === nearest1 && d1 < 360) target = 1.0;
            else if (i === nearest2 && d2 < 280) target = 0.50 * (1 - d2 / 280);
          }
          // Softly reveal constellations gliding through the mid-viewport while scrolling!
          if (darkScrollEnergy > 0.04 && cent.syNorm > 0.14 && cent.syNorm < 0.88) {
            const bandFocus = 1.0 - Math.abs(cent.syNorm - 0.52) / 0.42;
            target = Math.max(target, Math.max(0, bandFocus) * darkScrollEnergy * 0.62);
          }
        }
        constGlow[i] += (target - constGlow[i]) * (target > constGlow[i] ? 0.11 : 0.045);
        if (Math.abs(target - constGlow[i]) > 0.005) keepRunning = true;
      }
      if (pointerInside && idleMs < 2400) keepRunning = true;

      if (glActive) {
        if (!is3DActive) {
          starGL._clearedFor3D = false;
          starGL.renderDark(now * 0.001, fxX, fxY, constGlow, themeIntro, qFadeSmooth, scrollNorm);
        } else if (!starGL._clearedFor3D) {
          starGL.clear();
          starGL._clearedFor3D = true;
        }
      } else if (fallbackStarsCanvas && !is3DActive) {
        ctx.drawImage(fallbackStarsCanvas, 0, 0, W, H);
      }
      // In 3D mode (or 2D fallback), paint a subtle celestial nebula cursor halo over the 3D starfield so Dark cursor FX always responds!
      if ((is3DActive || !glActive) && qFadeSmooth > 0.02 && fxX >= 0) {
        ctx.save();
        const hR = 140;
        const gStar = ctx.createRadialGradient(fxX, fxY, 6, fxX, fxY, hR);
        gStar.addColorStop(0, `rgba(175, 224, 255, ${(0.26 * qFadeSmooth).toFixed(3)})`);
        gStar.addColorStop(0.45, `rgba(116, 174, 255, ${(0.10 * qFadeSmooth).toFixed(3)})`);
        gStar.addColorStop(1, 'rgba(80, 130, 255, 0)');
        ctx.fillStyle = gStar;
        ctx.beginPath();
        ctx.arc(fxX, fxY, hR, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Draw ornate celestial star-atlas filaments locked to the exact 0.52x parallax sky!
      for (let i = 0; i < CONSTELLATIONS.length; i++) {
        const g = constGlow[i];
        if (g < 0.03) continue;
        const c = CONSTELLATIONS[i];
        ctx.save();
        const edgeCount = c.edges.length;
        for (let ei = 0; ei < edgeCount; ei++) {
          const [aIdx, bIdx] = c.edges[ei];
          const ayNorm = darkConstYNorm(c.pts[aIdx][1], scrollNorm);
          const byNorm = darkConstYNorm(c.pts[bIdx][1], scrollNorm);
          // Skip edges that wrap across the 3-screen sky boundary or sit off-screen
          if (ayNorm > 1.12 || byNorm > 1.12 || Math.abs(ayNorm - byNorm) > 0.5) continue;
          const ax = c.pts[aIdx][0] * W, ay = ayNorm * H;
          const bx = c.pts[bIdx][0] * W, by = byNorm * H;
          const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
          const ux = dx / len, uy = dy / len;
          const gap = Math.min(7, len * 0.16);
          const x0 = ax + ux * gap, y0 = ay + uy * gap;
          const x1Full = bx - ux * gap, y1Full = by - uy * gap;
          const prog = Math.max(0, Math.min(1, g * (1.25 + edgeCount * 0.14) - ei * 0.11));
          if (prog <= 0.01) continue;
          const x1 = x0 + (x1Full - x0) * prog;
          const y1 = y0 + (y1Full - y0) * prog;

          const grad = ctx.createLinearGradient(x0, y0, x1Full, y1Full);
          grad.addColorStop(0, `rgba(255, 242, 206, ${(g * 0.72).toFixed(3)})`);
          grad.addColorStop(0.5, `rgba(136, 214, 255, ${(g * 0.85).toFixed(3)})`);
          grad.addColorStop(1, `rgba(255, 242, 206, ${(g * 0.72).toFixed(3)})`);

          ctx.strokeStyle = `rgba(116, 204, 255, ${(g * 0.22).toFixed(3)})`;
          ctx.lineWidth = 4.2;
          ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();

          ctx.strokeStyle = grad;
          ctx.lineWidth = 1.25;
          ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();

          if (prog > 0.05 && prog < 0.98) {
            ctx.fillStyle = `rgba(255, 250, 232, ${(0.85 * g).toFixed(3)})`;
            ctx.beginPath(); ctx.arc(x1, y1, 2.2, 0, Math.PI * 2); ctx.fill();
          }
        }

        // Delicate rotating astrolabe ring around the constellation's brightest alpha star
        let alphaPt = c.pts[0];
        for (const p of c.pts) if (p[2] > alphaPt[2]) alphaPt = p;
        const alphaYNorm = darkConstYNorm(alphaPt[1], scrollNorm);
        if (alphaYNorm <= 1.08) {
          const rx = alphaPt[0] * W, ry = alphaYNorm * H;
          ctx.translate(rx, ry);
          ctx.rotate(now * 0.00045);
          ctx.strokeStyle = `rgba(255, 236, 188, ${(g * 0.52).toFixed(3)})`;
          ctx.lineWidth = 0.9;
          ctx.setLineDash([2, 5]);
          ctx.beginPath(); ctx.arc(0, 0, 12 + g * 5, 0, Math.PI * 2); ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.restore();
      }

      // Rare shooting star streak across the twilight sky
      for (let i = meteors.length - 1; i >= 0; i--) {
        const mt = meteors[i];
        mt.x += mt.vx; mt.y += mt.vy;
        mt.life -= 0.032;
        if (mt.life <= 0) { meteors.splice(i, 1); continue; }
        keepRunning = true;
        ctx.save();
        const mg = ctx.createLinearGradient(mt.x, mt.y, mt.x - mt.vx * 6, mt.y - mt.vy * 6);
        mg.addColorStop(0, `rgba(255, 252, 238, ${(0.9 * mt.life).toFixed(3)})`);
        mg.addColorStop(0.4, `rgba(148, 220, 255, ${(0.45 * mt.life).toFixed(3)})`);
        mg.addColorStop(1, 'rgba(148, 220, 255, 0)');
        ctx.strokeStyle = mg;
        ctx.lineWidth = 1.8;
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(mt.x, mt.y); ctx.lineTo(mt.x - mt.vx * 6, mt.y - mt.vy * 6); ctx.stroke();
        ctx.restore();
      }
    } else if (skin === 'synthwave') {
      // GPU shader handles rolling CRT static + screen-locked scanlines when WebGL is available;
      // keep crisp 2D scanline & phosphor-pixel fallback if WebGL is unavailable or context-lost!
      if (!glActive) {
        const fade = qFadeSmooth;
        if (fade > 0.015 && fxPos.init) {
          if (Math.abs(qTarget - qFadeSmooth) > 0.005 || pointerInside) keepRunning = true;
          crtRoll = (crtRoll + 2.8) % 96;
          const Rx = 110 + 170 * fade;
          const Ry = 48 + 76 * fade;
          ctx.save();
          ctx.beginPath();
          ctx.ellipse(fxX, fxY, Rx, Ry, 0, 0, Math.PI * 2);
          ctx.clip();
          const grd = ctx.createRadialGradient(fxX, fxY, 6, fxX, fxY, Rx);
          grd.addColorStop(0, `rgba(40, 252, 255, ${(0.34 * fade).toFixed(3)})`);
          grd.addColorStop(0.5, `rgba(255, 20, 155, ${(0.24 * fade).toFixed(3)})`);
          grd.addColorStop(1, 'rgba(10, 4, 28, 0)');
          ctx.fillStyle = grd;
          ctx.fillRect(fxX - Rx, fxY - Ry, Rx * 2, Ry * 2);
          // Quantized CRT phosphor static pixels + rolling horizontal sync bar
          const tick = Math.floor(now * 0.024);
          for (let k = 0; k < 28; k++) {
            const h1 = Math.sin(k * 12.9898 + tick * 78.233) * 43758.5453;
            const h2 = Math.sin(k * 93.9898 + tick * 37.719) * 24634.6345;
            const u = h1 - Math.floor(h1), v = h2 - Math.floor(h2);
            const px = fxX + (u - 0.5) * Rx * 1.6;
            const py = Math.floor((fxY + (v - 0.5) * Ry * 1.6) / 4) * 4;
            ctx.fillStyle = k % 2 === 0
              ? `rgba(40, 252, 255, ${(0.62 * fade).toFixed(3)})`
              : `rgba(255, 36, 178, ${(0.58 * fade).toFixed(3)})`;
            ctx.fillRect(px, py, 6 + (k % 3) * 4, 2);
          }
          ctx.globalCompositeOperation = 'destination-out';
          ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
          const sy0 = Math.max(0, Math.floor((fxY - Ry) / 4) * 4);
          const sy1 = Math.min(H, Math.ceil(fxY + Ry));
          for (let sy = sy0; sy <= sy1; sy += 4) ctx.fillRect(fxX - Rx, sy, Rx * 2, 1.5);
          ctx.restore();
        }
      }
      // Secondary 2D CRT pulse fallback (GPU shader renders the full pixel-glitch shockwave for the lead pulse!)
      if (synthPulses.length > 0) {
        const startIdx = glActive ? synthPulses.length - 2 : synthPulses.length - 1;
        for (let i = startIdx; i >= 0; i--) {
          const sp = synthPulses[i];
          const enter = Math.min(1, (1 - sp.life) * 9.0);
          const a = enter * sp.life * sp.life * (glActive ? 0.65 : 1.0);
          ctx.save();
          // Chromatic-split CRT outer magenta & core cyan rings
          ctx.strokeStyle = `rgba(255, 20, 155, ${(0.72 * a).toFixed(3)})`;
          ctx.lineWidth = 2.6;
          ctx.beginPath(); ctx.arc(sp.x, sp.y, sp.r + 3.0, 0, Math.PI * 2); ctx.stroke();
          ctx.strokeStyle = `rgba(40, 252, 255, ${(0.88 * a).toFixed(3)})`;
          ctx.lineWidth = 2.2;
          ctx.beginPath(); ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2); ctx.stroke();
          // Punch screen-locked 4px CRT scanline gaps strictly across this pulse's bounds
          ctx.globalCompositeOperation = 'destination-out';
          ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
          const y0 = Math.max(0, Math.floor((sp.y - sp.r - 12) / 4) * 4);
          const y1 = Math.min(H, Math.ceil(sp.y + sp.r + 12));
          const x0 = Math.max(0, sp.x - sp.r - 12);
          const w0 = (sp.r + 12) * 2;
          for (let sy = y0; sy <= y1; sy += 4) ctx.fillRect(x0, sy, w0, 1.5);
          ctx.restore();
        }
      }
    } else if (skin === 'gundam') {
      // Multi-Era Gundam Targeting Suite (UC Panoramic Servo + Wing ZERO Predictive Lead + SEED Multi-Lock + 00 Optical Scope)
      // Stays active while gundamIntro > 0.01 so brackets unlock & smoothly retract on touch release / mouse leave!
      if (servo.active && (pointerInside || gundamIntro > 0.01)) {
        const dx = mx - servo.x, dy = my - servo.y;
        servo.vx = servo.vx * 0.72 + dx * 0.14;
        servo.vy = servo.vy * 0.72 + dy * 0.14;
        servo.x += servo.vx;
        servo.y += servo.vy;
        const err = Math.hypot(dx, dy);
        const locked = pointerInside && err < 8 && Math.hypot(servo.vx, servo.vy) < 1.2;
        servo.lock += ((locked ? 1 : 0) - servo.lock) * 0.16;
        const fadeTarget = pointerInside && idleMs < 1600 ? 1 : 0;
        gundamIntro += (fadeTarget - gundamIntro) * (fadeTarget > gundamIntro ? 0.14 : 0.055);
        const fade = gundamIntro;
        if (fade > 0.02) {
          if (err > 0.5 || Math.abs(servo.lock - (locked ? 1 : 0)) > 0.02 || Math.abs(fadeTarget - gundamIntro) > 0.005) keepRunning = true;
          const x = servo.x, y = servo.y;
          const spread = (50 - servo.lock * 16 + Math.min(24, err * 0.18)) * (0.55 + 0.45 * fade);
          const isLock = servo.lock > 0.65;
          const colMain = isLock ? `rgba(217, 46, 59, ${(0.62 * fade).toFixed(3)})` : `rgba(22, 85, 164, ${(0.58 * fade).toFixed(3)})`;
          const colCyan = `rgba(38, 184, 216, ${(0.50 * fade).toFixed(3)})`;
          const colAmber = `rgba(217, 155, 24, ${(0.68 * fade).toFixed(3)})`;
          const colGN = `rgba(34, 186, 128, ${(0.48 * fade).toFixed(3)})`;

          ctx.save();
          // 1. UC (Zeta/Unicorn) 360-deg Panoramic Orthogonal Axes + Range Scale Ticks
          ctx.strokeStyle = `rgba(22, 85, 164, ${(0.18 * fade).toFixed(3)})`;
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(0, y); ctx.lineTo(x - spread - 16, y);
          ctx.moveTo(x + spread + 16, y); ctx.lineTo(W, y);
          ctx.moveTo(x, 0); ctx.lineTo(x, y - spread - 16);
          ctx.moveTo(x, y + spread + 16); ctx.lineTo(x, H);
          // Fine peripheral vernier tick marks along horizontal & vertical axes
          for (let k = 1; k <= 4; k++) {
            const dTick = spread + 22 + k * 24;
            const tLen = k % 2 === 0 ? 5 : 3;
            ctx.moveTo(x - dTick, y - tLen); ctx.lineTo(x - dTick, y + tLen);
            ctx.moveTo(x + dTick, y - tLen); ctx.lineTo(x + dTick, y + tLen);
            ctx.moveTo(x - tLen, y - dTick); ctx.lineTo(x + tLen, y - dTick);
            ctx.moveTo(x - tLen, y + dTick); ctx.lineTo(x + tLen, y + dTick);
          }
          ctx.stroke();

          // 2. AC (Wing ZERO) Predictive Future-Trajectory Lead Diamond & Branching Probability Vectors
          const leadDist = Math.hypot(servo.leadX - mx, servo.leadY - my);
          if (leadDist > 12 && idleMs < 240) {
            const lx = servo.leadX, ly = servo.leadY;
            const la = Math.atan2(ly - my, lx - mx);
            ctx.strokeStyle = colAmber;
            ctx.lineWidth = 0.9;
            ctx.setLineDash([3, 4]);
            ctx.beginPath();
            ctx.moveTo(x, y); ctx.lineTo(lx, ly);
            // Twin subtle ZERO probability branch vectors (+/- 18 deg)
            ctx.moveTo(mx, my); ctx.lineTo(mx + Math.cos(la + 0.32) * leadDist * 0.72, my + Math.sin(la + 0.32) * leadDist * 0.72);
            ctx.moveTo(mx, my); ctx.lineTo(mx + Math.cos(la - 0.32) * leadDist * 0.72, my + Math.sin(la - 0.32) * leadDist * 0.72);
            ctx.stroke();
            ctx.setLineDash([]);
            // Predictive target diamond
            ctx.beginPath();
            ctx.moveTo(lx, ly - 7); ctx.lineTo(lx + 7, ly); ctx.lineTo(lx, ly + 7); ctx.lineTo(lx - 7, ly); ctx.closePath();
            ctx.stroke();
          }

          // 3. CE (SEED Multi-Lock-On) Secondary Sub-Locks on nearby photo corners + calculation tethers
          for (const sl of servo.subLocks) {
            ctx.strokeStyle = sl.locked ? `rgba(217, 46, 59, ${(0.28 * fade).toFixed(3)})` : `rgba(38, 184, 216, ${(0.24 * fade).toFixed(3)})`;
            ctx.lineWidth = 0.75;
            ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(sl.x, sl.y); ctx.stroke();

            // Concentric SEED multi-lock square/diamond box
            const sr = sl.locked ? 7 : 10;
            ctx.strokeStyle = sl.locked ? colMain : colCyan;
            ctx.lineWidth = 1.1;
            ctx.strokeRect(sl.x - sr, sl.y - sr, sr * 2, sr * 2);
            if (sl.locked) {
              ctx.beginPath();
              ctx.moveTo(sl.x, sl.y - sr - 3); ctx.lineTo(sl.x + sr + 3, sl.y);
              ctx.lineTo(sl.x, sl.y + sr + 3); ctx.lineTo(sl.x - sr - 3, sl.y); ctx.closePath();
              ctx.stroke();
            }
          }

          // 4. AD (Gundam 00 Dynames) Counter-Rotating Minimalist Cyan & GN-Emerald Optical Aperture Rings
          const rot1 = now * 0.0009;
          const rot2 = -now * 0.0014;
          ctx.strokeStyle = colCyan;
          ctx.lineWidth = 0.95;
          ctx.setLineDash([14, 9, 4, 9]);
          ctx.beginPath(); ctx.arc(x, y, spread * 0.76, rot1, rot1 + Math.PI * 2); ctx.stroke();
          ctx.strokeStyle = colGN;
          ctx.lineWidth = 0.85;
          ctx.setLineDash([7, 13]);
          ctx.beginPath(); ctx.arc(x, y, spread * 0.50, rot2, rot2 + Math.PI * 2); ctx.stroke();
          ctx.setLineDash([]);

          // 5. UC Chamfered Outer Lock-On Brackets (contract & shift to NT-D crimson on lock!)
          ctx.strokeStyle = colMain;
          ctx.lineWidth = isLock ? 1.7 : 1.35;
          const b = 13;
          const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
          ctx.beginPath();
          for (const [cx, cy] of corners) {
            const bx = x + cx * spread, by = y + cy * spread;
            ctx.moveTo(bx - cx * b, by);
            ctx.lineTo(bx - cx * 3, by);
            ctx.lineTo(bx, by - cy * 3);
            ctx.lineTo(bx, by - cy * b);
          }
          ctx.stroke();

          // Amber rangefinder calipers + crisp center lock ticks
          ctx.strokeStyle = colAmber;
          ctx.lineWidth = 1.15;
          ctx.beginPath();
          ctx.moveTo(x - 7, y - spread - 6); ctx.lineTo(x + 7, y - spread - 6);
          ctx.moveTo(x - 7, y + spread + 6); ctx.lineTo(x + 7, y + spread + 6);
          ctx.moveTo(x - spread - 6, y - 7); ctx.lineTo(x - spread - 6, y + 7);
          ctx.moveTo(x + spread + 6, y - 7); ctx.lineTo(x + spread + 6, y + 7);
          ctx.stroke();
          ctx.restore();
        }
      }
    } else if (skin === 'beach') {
      // Physical sand displacement on dry/damp beach (waves naturally wash marks smooth if the tide reaches them!)
      for (let i = sandMarks.length - 1; i >= 0; i--) {
        const m = sandMarks[i];
        const hFromBottom = 1 - m.y / Math.max(1, H);
        const washed = hFromBottom < tide.level + 0.03;
        m.life -= washed ? 0.08 : 0.011;
        if (m.life <= 0) { sandMarks.splice(i, 1); continue; }
        keepRunning = true;
        const enter = Math.min(1, (1 - m.life) * 8.5);
        const a = m.life * m.life * enter;
        ctx.save();
        const trough = ctx.createRadialGradient(m.x, m.y, 1, m.x, m.y, m.r);
        trough.addColorStop(0, `rgba(154, 114, 58, ${(0.24 * a).toFixed(3)})`);
        trough.addColorStop(0.65, `rgba(182, 142, 84, ${(0.10 * a).toFixed(3)})`);
        trough.addColorStop(1, 'rgba(182, 142, 84, 0)');
        ctx.fillStyle = trough;
        ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2); ctx.fill();

        for (const side of [-1, 1]) {
          const rx = m.x + m.nx * side * (m.r * 0.78);
          const ry = m.y + m.ny * side * (m.r * 0.78);
          ctx.fillStyle = `rgba(255, 248, 220, ${(0.34 * a).toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(rx, ry, m.r * 0.55, m.r * 0.24, m.angle, 0, Math.PI * 2);
          ctx.fill();
        }
        // Batch bright & dark sand grains into 2 path fills instead of 10+ separate fills per mark
        const settle = 0.55 + 0.45 * m.life;
        ctx.fillStyle = `rgba(255, 250, 226, ${(0.58 * a).toFixed(3)})`;
        ctx.beginPath();
        for (const g of m.grains) {
          if (!g.bright) continue;
          const gx = m.x + g.ox * settle, gy = m.y + g.oy * settle;
          ctx.moveTo(gx + g.r, gy);
          ctx.arc(gx, gy, g.r, 0, Math.PI * 2);
        }
        ctx.fill();
        ctx.fillStyle = `rgba(164, 124, 68, ${(0.42 * a).toFixed(3)})`;
        ctx.beginPath();
        for (const g of m.grains) {
          if (g.bright) continue;
          const gx = m.x + g.ox * settle, gy = m.y + g.oy * settle;
          ctx.moveTo(gx + g.r, gy);
          ctx.arc(gx, gy, g.r, 0, Math.PI * 2);
        }
        ctx.fill();
        ctx.restore();
      }
      if (!starGL && (tide.level > 0.008 || tide.wet > 0.008)) {
        const yWater = H * (1 - tide.level);
        const yWet = H * (1 - tide.wet);
        ctx.save();
        ctx.fillStyle = 'rgba(164, 126, 74, 0.24)';
        ctx.fillRect(0, yWet, W, H - yWet);
        const grd = ctx.createLinearGradient(0, yWater, 0, H);
        grd.addColorStop(0, 'rgba(150, 236, 232, 0.42)');
        grd.addColorStop(0.35, 'rgba(41, 198, 196, 0.56)');
        grd.addColorStop(1, 'rgba(16, 114, 144, 0.72)');
        ctx.fillStyle = grd;
        ctx.fillRect(0, yWater, W, H - yWater);
        ctx.restore();
      }
    } else if (skin === 'iceCream') {
      // GPU Ping-Pong FBO handles glossy cream stains & gravity drips; 2D renders crisp sprinkles (or full fallback)
      for (let i = creamSmears.length - 1; i >= 0; i--) {
        const s = creamSmears[i];
        s.life -= 0.0031;
        if (s.life <= 0) { creamSmears.splice(i, 1); continue; }
        keepRunning = true;
        const a = Math.min(1, s.life * 1.45);
        ctx.save();
        if (!starGL) {
          ctx.globalAlpha = a * 0.58;
          ctx.lineCap = 'round';
          ctx.strokeStyle = s.fill;
          ctx.lineWidth = s.w * (0.74 + 0.26 * s.life);
          ctx.beginPath(); ctx.moveTo(s.px, s.py); ctx.lineTo(s.x, s.y); ctx.stroke();
        }
        ctx.globalAlpha = a * 0.78;
        for (const sp of s.spr) {
          // Sprinkles gently slide slightly downward with the melting cream!
          sp.oy += 0.04 * s.life;
          ctx.save();
          ctx.translate(s.x + sp.ox, s.y + sp.oy);
          ctx.rotate(sp.rot);
          ctx.fillStyle = sp.col;
          ctx.fillRect(-3.5, -1.3, 7, 2.6);
          ctx.restore();
        }
        ctx.restore();
      }
      if (!starGL) {
        for (let i = creamDrips.length - 1; i >= 0; i--) {
          const d = creamDrips[i];
          d.life -= 0.0032;
          if (d.life <= 0) { creamDrips.splice(i, 1); continue; }
          keepRunning = true;
          if (d.len < d.maxLen) d.len += d.vy * (0.28 + (1 - d.len / d.maxLen) * 0.95);
          ctx.save();
          ctx.globalAlpha = Math.min(1, d.life * 1.4) * 0.66;
          ctx.fillStyle = d.fill; ctx.strokeStyle = d.fill; ctx.lineCap = 'round';
          ctx.lineWidth = Math.max(2, d.w * 0.68);
          ctx.beginPath(); ctx.moveTo(d.x, d.y); ctx.lineTo(d.x, d.y + d.len); ctx.stroke();
          ctx.beginPath(); ctx.arc(d.x, d.y + d.len, d.w * 0.65, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        }
      }
    } else if (skin === 'comicBook') {
      // Speed-reactive irregular Ben-Day halftone shadow shapes: expand boldly on fast sweeps, shrink down as you slow/stop!
      if (idleMs > 70) comicSpeedSmooth *= 0.88;
      const liveSpeedBoost = 0.72 + Math.min(0.65, comicSpeedSmooth / 36);
      const pitch = 11;
      const dotWeights = new Map();
      for (let i = comicMarks.length - 1; i >= 0; i--) {
        const m = comicMarks[i];
        m.life -= 0.017;
        if (m.life <= 0) { comicMarks.splice(i, 1); continue; }
        keepRunning = true;
        // Pop outward cleanly on spawn, then shrink dynamically with life & live cursor speed!
        const targetR = m.r * (0.28 + 0.72 * m.life) * liveSpeedBoost;
        m.curR += (targetR - m.curR) * (targetR > m.curR ? 0.34 : 0.18);
        const effR = m.curR;
        if (effR < 4) continue;
        const effStretch = 1 + (m.stretch - 1) * (0.35 + 0.65 * m.life);
        const ca = Math.cos(-m.angle), sa = Math.sin(-m.angle);
        const bound = effR * effStretch * 1.15;
        const rowMin = Math.floor((m.y - bound) / pitch);
        const rowMax = Math.ceil((m.y + bound) / pitch);
        const colMin = Math.floor((m.x - bound) / pitch);
        const colMax = Math.ceil((m.x + bound) / pitch);
        for (let row = rowMin; row <= rowMax; row++) {
          const gy = row * pitch;
          const xOff = (row & 1) ? pitch * 0.5 : 0;
          for (let col = colMin; col <= colMax; col++) {
            const gx = col * pitch + xOff;
            const dx0 = gx - m.x, dy0 = gy - m.y;
            const lx = (dx0 * ca - dy0 * sa) / effStretch;
            const ly = dx0 * sa + dy0 * ca;
            const th = Math.atan2(ly, lx);
            const rEdge = effR * (0.66 + 0.24 * Math.sin(3 * th + m.ph1) + 0.16 * Math.cos(5 * th + m.ph2));
            const d = Math.hypot(lx, ly);
            if (d > rEdge) continue;
            const enter = Math.min(1, (1 - m.life) * 8.0);
            const w = Math.pow(1 - d / rEdge, 1.05) * m.life * enter * (0.7 + 0.45 * m.spNorm);
            const key = `${col},${row}`;
            const prev = dotWeights.get(key);
            if (!prev || w > prev.w) dotWeights.set(key, { gx, gy, w });
          }
        }
      }
      if (dotWeights.size) {
        ctx.save();
        for (const { gx, gy, w } of dotWeights.values()) {
          if (w < 0.05) continue;
          const rad = 0.5 + Math.min(4.5, w * 4.2);
          if (w > 0.22) {
            ctx.fillStyle = `rgba(0, 180, 216, ${(0.30 * w).toFixed(3)})`;
            ctx.beginPath(); ctx.arc(gx - 2.2, gy - 1.4, rad * 0.82, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = `rgba(217, 30, 54, ${(0.32 * w).toFixed(3)})`;
            ctx.beginPath(); ctx.arc(gx + 2.0, gy + 1.6, rad * 0.78, 0, Math.PI * 2); ctx.fill();
          }
          ctx.fillStyle = `rgba(20, 20, 24, ${(0.66 * Math.min(1, w * 1.2)).toFixed(3)})`;
          ctx.beginPath(); ctx.arc(gx, gy, rad, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }
    } else if (skin === 'manga') {
      // Sumi-e 26-bristle fude brush: volume-proportional organic capillary bleed (nijimi) + kasure bristles (~4.0s linger)
      // 1. Organic irregular nijimi bleed pools — bleed more where more ink pooled, almost zero on dry flicks!
      for (let i = inkBleeds.length - 1; i >= 0; i--) {
        const b = inkBleeds[i];
        b.life -= 0.0042; // ~3.9s linger (2nd longest, right behind Ice Cream)
        if (b.life <= 0) { inkBleeds.splice(i, 1); continue; }
        keepRunning = true;
        // Capillary wicking slows naturally as water evaporates into washi fibers
        const wick = b.life * b.life * 0.42 * b.creep;
        if (wick > 0.008) {
          for (const pt of b.poly) {
            pt.x += pt.nx * pt.rate * wick;
            pt.y += pt.ny * pt.rate * wick;
          }
        }
        const a = Math.min(1, b.life * 1.35);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(b.poly[0].x, b.poly[0].y);
        for (let j = 1; j < b.poly.length; j++) ctx.lineTo(b.poly[j].x, b.poly[j].y);
        ctx.closePath();
        ctx.fillStyle = `rgba(34, 34, 40, ${(0.085 * Math.min(1.2, b.load) * a).toFixed(3)})`;
        ctx.fill();
        // Faint capillary tide-line where water front meets washi fibers
        ctx.strokeStyle = `rgba(22, 22, 28, ${(0.09 * Math.min(1.1, b.load) * a * (0.4 + 0.6 * (1 - b.life))).toFixed(3)})`;
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.restore();
      }

      // 2. Individual spring-coupled fude bristles catching on raised washi fibers
      for (let i = inkStrokes.length - 1; i >= 0; i--) {
        const s = inkStrokes[i];
        s.life -= 0.0043;
        if (s.life <= 0) { inkStrokes.splice(i, 1); continue; }
        keepRunning = true;
        const a = Math.min(1, s.life * 1.35);
        ctx.save();
        ctx.lineCap = 'round';
        for (const [x0, y0, x1, y1, w, ink] of s.segs) {
          ctx.strokeStyle = `rgba(18, 18, 22, ${(0.58 * ink * a).toFixed(3)})`;
          ctx.lineWidth = w;
          ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
        }
        ctx.restore();
      }

      // 3. Organic sumi-ink & rare vermilion hanko-seal flick droplets absorbing into paper
      for (let i = inkDrops.length - 1; i >= 0; i--) {
        const d = inkDrops[i];
        d.life -= 0.0045;
        d.x += d.vx; d.y += d.vy;
        d.vx *= 0.84; d.vy *= 0.84;
        d.r += (d.maxR - d.r) * 0.065;
        if (d.life <= 0) { inkDrops.splice(i, 1); continue; }
        keepRunning = true;
        const a = Math.min(1, d.life * 1.35);
        ctx.save();
        ctx.fillStyle = d.red
          ? `rgba(212, 19, 53, ${(0.16 * a).toFixed(3)})`
          : `rgba(20, 20, 24, ${(0.15 * a).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(d.x, d.y, d.r * 1.75, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = d.red
          ? `rgba(212, 19, 53, ${(0.64 * a).toFixed(3)})`
          : `rgba(18, 18, 22, ${(0.64 * a).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    } else if (skin === 'pastel') {
      // Realistic randomized watercolor-on-paper bleed (~3.0s linger): per-vertex uneven paper-fiber wicking + wet-edge pigment pooling!
      for (let i = waterPools.length - 1; i >= 0; i--) {
        const p = waterPools[i];
        p.life -= 0.0056; // ~3.0s linger (after Ice Cream & Manga Ink)
        p.hue = (p.hue + 0.25) % 360;
        if (p.life <= 0) { waterPools.splice(i, 1); continue; }
        keepRunning = true;
        const a = Math.min(1, p.life * 1.3);
        const wick = p.life * p.life * 0.58; // fast wet spread initially, slowing as paper dries
        ctx.save();
        ctx.globalCompositeOperation = 'multiply';

        for (let l = 0; l < p.layers.length; l++) {
          const poly = p.layers[l];
          const layerWick = wick * (1 - l * 0.22);
          if (layerWick > 0.006) {
            for (const pt of poly) {
              pt.x += pt.nx * pt.rate * layerWick;
              pt.y += pt.ny * pt.rate * layerWick;
            }
          }
          ctx.beginPath();
          ctx.moveTo(poly[0].x, poly[0].y);
          for (let j = 1; j < poly.length; j++) ctx.lineTo(poly[j].x, poly[j].y);
          ctx.closePath();

          // Soft translucent watercolor wash glaze
          const lHue = (p.hue + l * 22) % 360;
          ctx.fillStyle = `hsla(${lHue.toFixed(0)}, 76%, 80%, ${(0.115 * a).toFixed(3)})`;
          ctx.fill();

          // Characteristic wet-edge pigment pooling ("cauliflower drying rim") intensifying as wash dries
          if (l === 0) {
            const dryPool = 0.35 + 0.65 * (1 - p.life);
            ctx.strokeStyle = `hsla(${lHue.toFixed(0)}, 66%, 62%, ${(0.25 * a * dryPool).toFixed(3)})`;
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }
        }
        ctx.restore();
      }
    } else if (skin === 'hiVis') {
      // Crisp, zero-blur high-contrast yellow/white tactical sonar grid & intersection ticks (smooth morph, intro & outro!)
      const fade = qFadeSmooth;
      if (fade > 0.02 && fxPos.init) {
        if (Math.abs(qTarget - qFadeSmooth) > 0.005) keepRunning = true;
        const step = 56;
        const x0 = Math.floor((fxX - 170) / step) * step;
        const y0 = Math.floor((fxY - 170) / step) * step;
        ctx.save();
        for (let gx = x0; gx <= fxX + 170; gx += step) {
          for (let gy = y0; gy <= fxY + 170; gy += step) {
            const d = Math.hypot(gx - fxX, gy - fxY);
            if (d > 168) continue;
            const t = (1 - d / 168) * fade;
            ctx.strokeStyle = t > 0.55 ? `rgba(238, 255, 0, ${(0.88 * t).toFixed(3)})` : `rgba(255, 255, 255, ${(0.55 * t).toFixed(3)})`;
            ctx.lineWidth = t > 0.55 ? 2 : 1.25;
            const arm = 4 + t * 7;
            ctx.beginPath();
            ctx.moveTo(gx - arm, gy); ctx.lineTo(gx + arm, gy);
            ctx.moveTo(gx, gy - arm); ctx.lineTo(gx, gy + arm);
            ctx.stroke();
          }
        }
        ctx.restore();
      }
      for (let i = hiVisPulses.length - 1; i >= 0; i--) {
        const hp = hiVisPulses[i];
        hp.life -= 0.026;
        hp.r += (hp.maxR - hp.r) * 0.1;
        if (hp.life <= 0) { hiVisPulses.splice(i, 1); continue; }
        keepRunning = true;
        const hpEnter = Math.min(1, (1 - hp.life) * 8.5);
        ctx.save();
        ctx.strokeStyle = `rgba(238, 255, 0, ${(0.62 * hp.life * hpEnter).toFixed(3)})`;
        ctx.lineWidth = 2;
        ctx.strokeRect(hp.gx - hp.r, hp.gy - hp.r, hp.r * 2, hp.r * 2);
        ctx.restore();
      }
      // Crisp zero-blur directional safety chevron arrows pulsing forward along sustained/fast sweeps!
      for (let i = hiVisArrows.length - 1; i >= 0; i--) {
        const ar = hiVisArrows[i];
        ar.life -= 0.024;
        ar.x += ar.vx; ar.y += ar.vy;
        ar.vx *= 0.92; ar.vy *= 0.92;
        if (ar.life <= 0) { hiVisArrows.splice(i, 1); continue; }
        keepRunning = true;
        const a = Math.min(1, ar.life * 1.35) * Math.min(1, (1 - ar.life) * 8.5);
        const s = 14 * ar.scale * (0.55 + 0.45 * Math.min(1, (1 - ar.life) * 9));
        ctx.save();
        ctx.translate(ar.x, ar.y);
        ctx.rotate(ar.angle);
        // Bold safety chevron arrow with crisp dark outline for instant high-contrast legibility
        ctx.beginPath();
        ctx.moveTo(-s * 0.9, -s * 0.72);
        ctx.lineTo(s * 0.25, -s * 0.72);
        ctx.lineTo(s * 1.05, 0);
        ctx.lineTo(s * 0.25, s * 0.72);
        ctx.lineTo(-s * 0.9, s * 0.72);
        ctx.lineTo(-s * 0.15, 0);
        ctx.closePath();
        ctx.fillStyle = `rgba(238, 255, 0, ${(0.88 * a).toFixed(3)})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(0, 0, 0, ${(0.90 * a).toFixed(3)})`;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
    } else if (skin === 'colorblind') {
      // Okabe-Ito colorblind-safe contour rings + redundant shape-coded field markers (distinguishable in monochrome!)
      const palette = ['#0072b2', '#e69f00', '#009e73'];
      for (let i = cbContours.length - 1; i >= 0; i--) {
        const cb = cbContours[i];
        cb.life -= 0.018;
        cb.r += (cb.maxR - cb.r) * 0.075;
        if (cb.life <= 0) { cbContours.splice(i, 1); continue; }
        keepRunning = true;
        const enter = Math.min(1, (1 - cb.life) * 7.5);
        ctx.save();
        ctx.globalAlpha = 0.52 * cb.life * enter;
        ctx.strokeStyle = palette[cb.idx];
        ctx.lineWidth = 1.6;
        // Distinct contour line dash per color family
        if (cb.idx === 1) ctx.setLineDash([6, 4]);
        else if (cb.idx === 2) ctx.setLineDash([2, 4]);
        ctx.beginPath(); ctx.arc(cb.gx, cb.gy, cb.r, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        // Distinct central geometric glyph (circle / triangle / square)
        const sz = 5 + (1 - cb.life) * 2;
        ctx.beginPath();
        if (cb.idx === 0) ctx.arc(cb.gx, cb.gy, sz, 0, Math.PI * 2);
        else if (cb.idx === 1) { ctx.moveTo(cb.gx, cb.gy - sz); ctx.lineTo(cb.gx + sz, cb.gy + sz); ctx.lineTo(cb.gx - sz, cb.gy + sz); ctx.closePath(); }
        else ctx.rect(cb.gx - sz, cb.gy - sz, sz * 2, sz * 2);
        ctx.stroke();
        ctx.restore();
      }
    } else if (skin === 'original') {
      // Outlaw Star cascading hexagonal Leyline bridge cells — exact 1:1 sub-pixel match to GPU lattice (S=34px)!
      const size = 34;
      for (const [k, cell] of hexCells.entries()) {
        cell.life -= 0.022;
        if (cell.life <= 0) { hexCells.delete(k); continue; }
        keepRunning = true;
        const [cx, cy] = hexToPixel(cell.q, cell.r, size);
        ctx.save();
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI / 3) * i;
          const vx0 = cx + size * Math.cos(a), vy0 = cy + size * Math.sin(a);
          if (i === 0) ctx.moveTo(vx0, vy0); else ctx.lineTo(vx0, vy0);
        }
        ctx.closePath();
        const enter = Math.min(1, (1 - cell.life) * 8.0);
        const cellAlpha = cell.life * enter;
        ctx.fillStyle = cell.coral
          ? `rgba(255, 121, 86, ${(0.16 * cellAlpha).toFixed(3)})`
          : `rgba(120, 238, 213, ${(0.16 * cellAlpha).toFixed(3)})`;
        ctx.fill();
        ctx.strokeStyle = cell.coral
          ? `rgba(255, 121, 86, ${(0.52 * cellAlpha).toFixed(3)})`
          : `rgba(120, 238, 213, ${(0.54 * cellAlpha).toFixed(3)})`;
        ctx.lineWidth = 1.25;
        ctx.stroke();
        ctx.restore();
      }
    } else if (skin === 'default' || skin === 'arizonaTea' || skin === 'tuxedo' || skin === 'helloKitty' || skin === 'nierAutomata' || skin === 'evangelion01' || skin === 'spiderMan') {
      // Spider: dynamic thrown spider webs + auto-woven catenary cross-strands + sticky mullion splats!
      if (skin === 'spiderMan' && (spideyWebs.length > 0 || spideySplats.length > 0)) {
        const beatTaut = audioPlaying ? audioBoost * 4.5 : 0;
        // 1. Advance web shoot & decay
        for (let i = spideyWebs.length - 1; i >= 0; i--) {
          const w = spideyWebs[i];
          if (w.shoot < 1) w.shoot = Math.min(1, w.shoot + 0.19);
          w.life -= 0.0046; // lingers ~3.6s across skyscraper windows
          if (w.life <= 0) spideyWebs.splice(i, 1);
          else keepRunning = true;
        }
        for (let i = spideySplats.length - 1; i >= 0; i--) {
          const sp = spideySplats[i];
          sp.life -= 0.0048;
          if (sp.life <= 0) spideySplats.splice(i, 1);
          else keepRunning = true;
        }

        // Helper to evaluate a point along a sagging thrown silk strand at parameter t in [0,1]
        const strandPt = (w, t) => {
          const ex = w.ox + (w.tx - w.ox) * w.shoot;
          const ey = w.oy + (w.ty - w.oy) * w.shoot;
          const sagNow = Math.max(2, w.sag * w.shoot - beatTaut);
          const cx = (w.ox + ex) * 0.5;
          const cy = (w.oy + ey) * 0.5 + sagNow;
          const u = 1 - t;
          return {
            x: u * u * w.ox + 2 * u * t * cx + t * t * ex,
            y: u * u * w.oy + 2 * u * t * cy + t * t * ey,
          };
        };

        // 2. Auto-woven catenary cross-strands connecting nearby thrown silk lines into real spider webs!
        ctx.save();
        ctx.lineCap = 'round';
        for (let i = 0; i < spideyWebs.length; i++) {
          const a = spideyWebs[i];
          if (a.shoot < 0.72) continue;
          let links = 0;
          for (let j = i + 1; j < spideyWebs.length && links < 3; j++) {
            const b = spideyWebs[j];
            if (b.shoot < 0.72) continue;
            const dOrig = Math.hypot(a.ox - b.ox, a.oy - b.oy);
            const dTip = Math.hypot(a.tx - b.tx, a.ty - b.ty);
            if (dOrig > 165 && dTip > 250) continue;
            if (dTip < 22) continue;
            links++;
            const alpha = Math.min(a.life, b.life) * 0.68;
            const rings = dOrig < 48 ? [0.24, 0.48, 0.70, 0.88] : [0.34, 0.60, 0.82];
            for (const t of rings) {
              const p1 = strandPt(a, t);
              const p2 = strandPt(b, t);
              const midX = (p1.x + p2.x) * 0.5;
              const midY = (p1.y + p2.y) * 0.5 + Math.hypot(p2.x - p1.x, p2.y - p1.y) * 0.14;
              // Soft glass drop-shadow
              ctx.strokeStyle = `rgba(12, 26, 52, ${(alpha * 0.34).toFixed(3)})`;
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.moveTo(p1.x + 2.5, p1.y + 3.5);
              ctx.quadraticCurveTo(midX + 2.5, midY + 3.5, p2.x + 2.5, p2.y + 3.5);
              ctx.stroke();
              // Pearl-white silk cross-strand
              ctx.strokeStyle = `rgba(248, 252, 255, ${(alpha * 0.92).toFixed(3)})`;
              ctx.lineWidth = 1.05;
              ctx.beginPath();
              ctx.moveTo(p1.x, p1.y);
              ctx.quadraticCurveTo(midX, midY, p2.x, p2.y);
              ctx.stroke();
            }
          }
        }

        // 3. Primary thrown silk zip-strands with crisp glass shadow + glowing pearl-white silk core
        for (const w of spideyWebs) {
          const ex = w.ox + (w.tx - w.ox) * w.shoot;
          const ey = w.oy + (w.ty - w.oy) * w.shoot;
          const sagNow = Math.max(2, w.sag * w.shoot - beatTaut);
          const cx = (w.ox + ex) * 0.5;
          const cy = (w.oy + ey) * 0.5 + sagNow;
          const alpha = Math.min(1, w.life * 1.15);

          // Cast shadow on skyscraper window pane
          ctx.strokeStyle = `rgba(10, 22, 46, ${(alpha * 0.34).toFixed(3)})`;
          ctx.lineWidth = w.thick + 1.4;
          ctx.beginPath();
          ctx.moveTo(w.ox + 3, w.oy + 4);
          ctx.quadraticCurveTo(cx + 3, cy + 4, ex + 3, ey + 4);
          ctx.stroke();

          // Outer cool-silver silk sheen
          ctx.strokeStyle = `rgba(218, 234, 255, ${(alpha * 0.78).toFixed(3)})`;
          ctx.lineWidth = w.thick + 0.9;
          ctx.beginPath();
          ctx.moveTo(w.ox, w.oy);
          ctx.quadraticCurveTo(cx, cy, ex, ey);
          ctx.stroke();

          // Bright pure-white silk filament core
          ctx.strokeStyle = `rgba(255, 255, 255, ${(alpha * 0.96).toFixed(3)})`;
          ctx.lineWidth = Math.max(0.9, w.thick * 0.75);
          ctx.beginPath();
          ctx.moveTo(w.ox, w.oy);
          ctx.quadraticCurveTo(cx, cy, ex, ey);
          ctx.stroke();

          // Fresh silk tension glint sparkle right as the strand snaps taut!
          if (w.life > 0.82) {
            const sp = strandPt(w, 0.45);
            const glA = (w.life - 0.82) / 0.18;
            ctx.fillStyle = `rgba(255, 255, 255, ${(glA * 0.9).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(sp.x, sp.y, 1.8 + glA * 1.4, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Live elastic tension tether from active moving cursor to most recent thrown anchor!
        if (pointerInside && qFadeSmooth > 0.18 && spideyWebs.length > 0 && mx >= 0) {
          const latest = spideyWebs[spideyWebs.length - 1];
          const dCur = Math.hypot(mx - latest.tx, my - latest.ty);
          if (dCur > 28 && dCur < 340) {
            ctx.strokeStyle = `rgba(255, 255, 255, ${(qFadeSmooth * 0.58).toFixed(3)})`;
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.moveTo(mx, my);
            ctx.quadraticCurveTo((mx + latest.tx) * 0.5, (my + latest.ty) * 0.5 + 8, latest.tx, latest.ty);
            ctx.stroke();
          }
        }

        // 4. Sticky multi-pronged web-splat impact nodes anchored to mullions & glass
        for (const sp of spideySplats) {
          const alpha = Math.min(1, sp.life * 1.1);
          ctx.strokeStyle = `rgba(12, 24, 48, ${(alpha * 0.28).toFixed(3)})`;
          ctx.lineWidth = 1.6;
          for (const leg of sp.legs) {
            ctx.beginPath();
            ctx.moveTo(sp.x + 2, sp.y + 3);
            ctx.lineTo(sp.x + Math.cos(leg.ang) * leg.len + 2, sp.y + Math.sin(leg.ang) * leg.len + 3);
            ctx.stroke();
          }
          ctx.strokeStyle = `rgba(255, 255, 255, ${(alpha * 0.9).toFixed(3)})`;
          ctx.lineWidth = 1.2;
          for (const leg of sp.legs) {
            ctx.beginPath();
            ctx.moveTo(sp.x, sp.y);
            ctx.lineTo(sp.x + Math.cos(leg.ang) * leg.len, sp.y + Math.sin(leg.ang) * leg.len);
            ctx.stroke();
          }
          ctx.fillStyle = `rgba(255, 255, 255, ${(alpha * 0.92).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // NieR: Automata precision YoRHa crosshair reticle tracking cursor gently
      if (skin === 'nierAutomata' && qFadeSmooth > 0.04 && fxPos.init) {
        keepRunning = true;
        ctx.save();
        ctx.globalAlpha = qFadeSmooth * 0.58;
        ctx.strokeStyle = '#454138';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(fxX - 28, fxY); ctx.lineTo(fxX - 8, fxY);
        ctx.moveTo(fxX + 8, fxY); ctx.lineTo(fxX + 28, fxY);
        ctx.moveTo(fxX, fxY - 28); ctx.lineTo(fxX, fxY - 8);
        ctx.moveTo(fxX, fxY + 8); ctx.lineTo(fxX, fxY + 28);
        ctx.stroke();
        ctx.strokeStyle = '#b84a39';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(fxX, fxY, 13, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
      // Evangelion 01 glowing NERV hex cells around cursor
      if (skin === 'evangelion01' && hexCells.size) {
        for (const [k, cell] of hexCells) {
          cell.life -= 0.022;
          if (cell.life <= 0) { hexCells.delete(k); continue; }
          keepRunning = true;
          const [cx, cy] = hexToPixel(cell.q, cell.r, 36);
          const a = cell.life * Math.min(1, (1 - cell.life) * 8);
          ctx.save();
          ctx.beginPath();
          for (let s = 0; s < 6; s++) {
            const ang = (Math.PI / 3) * s - Math.PI / 6;
            const px = cx + Math.cos(ang) * 34, py = cy + Math.sin(ang) * 34;
            if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fillStyle = cell.coral ? `rgba(255, 140, 26, ${(0.18 * a).toFixed(3)})` : `rgba(125, 255, 59, ${(0.14 * a).toFixed(3)})`;
          ctx.fill();
          ctx.strokeStyle = cell.coral ? `rgba(255, 140, 26, ${(0.58 * a).toFixed(3)})` : `rgba(125, 255, 59, ${(0.52 * a).toFixed(3)})`;
          ctx.lineWidth = 1.4;
          ctx.stroke();
          ctx.restore();
        }
      }
      // Hello Kitty: 3D/fallback plush blush cushion depression + trailing blush satin ribbon
      if (skin === 'helloKitty' && (is3DActive || !glActive) && quilt.depth > 0.02) {
        ctx.save();
        const rQ = quilt.radius * (0.95 + quilt.depth * 0.28);
        const grad = ctx.createRadialGradient(quilt.x, quilt.y, rQ * 0.08, quilt.x, quilt.y, rQ);
        grad.addColorStop(0, `rgba(220, 44, 118, ${(0.28 * quilt.depth).toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(255, 130, 185, ${(0.14 * quilt.depth).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(255, 180, 215, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(quilt.x, quilt.y, rQ, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      if (skin === 'helloKitty' && ribbonPts.length > 1) {
        for (let i = ribbonPts.length - 1; i >= 0; i--) {
          ribbonPts[i].life -= 0.028;
          if (ribbonPts[i].life <= 0) ribbonPts.splice(i, 1);
        }
        if (ribbonPts.length > 1) {
          keepRunning = true;
          ctx.save();
          ctx.lineCap = 'round'; ctx.lineJoin = 'round';
          for (let i = 1; i < ribbonPts.length; i++) {
            const p0 = ribbonPts[i - 1], p1 = ribbonPts[i];
            ctx.strokeStyle = `rgba(255, 112, 170, ${(0.52 * p1.life).toFixed(3)})`;
            ctx.lineWidth = 6.2 * p1.life;
            ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
          }
          ctx.restore();
        }
      }
      // Expanding ripples (AriZona tea-tin & Tuxedo art-deco lozenge)
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        rp.life -= 0.02;
        rp.r += (rp.maxR - rp.r) * 0.075;
        if (rp.life <= 0) { ripples.splice(i, 1); continue; }
        keepRunning = true;
        const enter = Math.min(1, (1 - rp.life) * 8.0);
        ctx.save();
        ctx.globalAlpha = rp.life * enter * 0.42;
        ctx.strokeStyle = rp.col;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        if (rp.diamond) {
          ctx.moveTo(rp.x, rp.y - rp.r); ctx.lineTo(rp.x + rp.r, rp.y);
          ctx.lineTo(rp.x, rp.y + rp.r); ctx.lineTo(rp.x - rp.r, rp.y); ctx.closePath();
        } else if (rp.oct) {
          // EVA-01 octagonal AT-Field barrier ring!
          for (let s = 0; s < 8; s++) {
            const ang = (Math.PI / 4) * s + Math.PI / 8;
            const px = rp.x + Math.cos(ang) * rp.r, py = rp.y + Math.sin(ang) * rp.r;
            if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.lineWidth = 2.0;
        } else if (rp.spideySense) {
          // Spider-Sense crisp crimson zigzag bolt arcs around pointer
          ctx.lineWidth = 1.8;
          for (let b = 0; b < 5; b++) {
            const baseA = (b / 5) * Math.PI * 2 + 0.3;
            const r0 = rp.r * 0.65, r1 = rp.r;
            const a1 = baseA + 0.12, a2 = baseA - 0.12;
            ctx.moveTo(rp.x + Math.cos(baseA) * r0, rp.y + Math.sin(baseA) * r0);
            ctx.lineTo(rp.x + Math.cos(a1) * ((r0 + r1) * 0.5), rp.y + Math.sin(a1) * ((r0 + r1) * 0.5));
            ctx.lineTo(rp.x + Math.cos(a2) * r1, rp.y + Math.sin(a2) * r1);
          }
        } else {
          ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
        }
        ctx.stroke();
        ctx.restore();
      }
      // Dynamic drifting petals / komorebi light / champagne motes / sparkles / YoRHa ticks / Spidey web strands
      for (let i = petals.length - 1; i >= 0; i--) {
        const p = petals[i];
        if (p.kind === 'webStrand') {
          p.life -= 0.032;
          if (p.life <= 0) { petals.splice(i, 1); continue; }
          keepRunning = true;
          ctx.save();
          ctx.globalAlpha = Math.min(1, p.life * 0.58);
          ctx.strokeStyle = p.s ? '#c41624' : '#123c8a';
          ctx.lineWidth = p.s ? 1.5 : 1.1;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          const mx = (p.x + p.vx) * 0.5, my = (p.y + p.vy) * 0.5 + 10;
          ctx.quadraticCurveTo(mx, my, p.vx, p.vy);
          ctx.stroke();
          ctx.restore();
          continue;
        }
        p.life -= p.kind === 'komorebi' ? 0.015 : p.kind === 'yorhaTick' ? 0.028 : 0.016;
        p.x += p.vx; p.y += p.vy; p.rot += p.vr;
        if (p.life <= 0) { petals.splice(i, 1); continue; }
        keepRunning = true;
        const enter = Math.min(1, (1 - p.life) * 7.0);
        const pAlpha = p.life * enter;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        if (p.kind === 'yorhaTick') {
          ctx.fillStyle = `rgba(69, 65, 56, ${(0.55 * pAlpha).toFixed(3)})`;
          ctx.fillRect(-p.s, -1.5, p.s * 2, 3);
          ctx.fillStyle = `rgba(184, 74, 57, ${(0.65 * pAlpha).toFixed(3)})`;
          ctx.fillRect(p.s + 2, -1.5, 3, 3);
        } else if (p.kind === 'sakura') {
          ctx.fillStyle = `rgba(255, 134, 180, ${(0.55 * pAlpha).toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(0, -p.s);
          ctx.bezierCurveTo(p.s * 0.8, -p.s * 0.5, p.s * 0.7, p.s * 0.6, 0, p.s);
          ctx.bezierCurveTo(-p.s * 0.7, p.s * 0.6, -p.s * 0.8, -p.s * 0.5, 0, -p.s);
          ctx.fill();
        } else if (p.kind === 'komorebi') {
          ctx.fillStyle = p.warm
            ? `rgba(255, 245, 188, ${(0.24 * pAlpha).toFixed(3)})`
            : `rgba(116, 198, 122, ${(0.18 * pAlpha).toFixed(3)})`;
          ctx.beginPath(); ctx.ellipse(0, 0, p.s, p.s * 0.52, 0, 0, Math.PI * 2); ctx.fill();
        } else if (p.kind === 'goldMote') {
          ctx.fillStyle = `rgba(232, 189, 104, ${(0.65 * pAlpha).toFixed(3)})`;
          ctx.fillRect(-p.s, -p.s, p.s * 2, p.s * 2);
        } else {
          // Vivid twinkling kawaii 4-point sparkles with crisp rose-pink halo so they shine on blush satin!
          const twinkle = 0.72 + 0.28 * Math.sin(now * 0.018 + p.x * 0.2);
          const sz = p.s * (0.75 + 0.25 * twinkle);
          ctx.globalAlpha = Math.min(1, pAlpha * 0.96);
          ctx.fillStyle = p.col || '#ffffff';
          ctx.strokeStyle = 'rgba(255, 58, 138, 0.82)';
          ctx.lineWidth = 1.15;
          ctx.beginPath();
          ctx.moveTo(0, -sz); ctx.quadraticCurveTo(0, 0, sz, 0);
          ctx.quadraticCurveTo(0, 0, 0, sz); ctx.quadraticCurveTo(0, 0, -sz, 0);
          ctx.quadraticCurveTo(0, 0, 0, -sz);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          // Tiny bright white core twinkle dot
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(0, 0, Math.max(1.2, sz * 0.18), 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }
    } else if (skin === 'random') {
      // World-locked Bauhaus kinetic nodes rotating & pulsing near pointer (smooth morph, intro & outro!)
      const fade = qFadeSmooth;
      if (fade > 0.02 && fxPos.init) {
        if (Math.abs(qTarget - qFadeSmooth) > 0.005) keepRunning = true;
        const step = 48;
        if (randColsDirty) {
          const cs = getComputedStyle(document.body);
          cachedRandMain = cs.getPropertyValue('--Main').trim() || '#78eed5';
          cachedRandAcc = cs.getPropertyValue('--Accent').trim() || '#ff7956';
          randColsDirty = false;
        }
        const colMain = cachedRandMain;
        const colAcc = cachedRandAcc;
        const x0 = Math.floor((fxX - 170) / step) * step;
        const y0 = Math.floor((fxY - 170) / step) * step;
        for (let gx = x0; gx <= fxX + 170; gx += step) {
          for (let gy = y0; gy <= fxY + 170; gy += step) {
            const d = Math.hypot(gx - fxX, gy - fxY);
            if (d > 165) continue;
            const t = (1 - d / 165) * fade;
            const kind = Math.abs((gx / step) * 3 + (gy / step) * 5) % 3;
            ctx.save();
            ctx.translate(gx, gy);
            ctx.rotate(t * Math.PI * 0.75 + Math.atan2(gy - fxY, gx - fxX) * 0.3);
            ctx.globalAlpha = t * 0.42;
            ctx.strokeStyle = kind === 1 ? colAcc : colMain;
            ctx.lineWidth = 1.4;
            const sz = 4 + t * 8;
            ctx.beginPath();
            if (kind === 0) ctx.arc(0, 0, sz, 0, Math.PI * 2);
            else if (kind === 1) ctx.rect(-sz * 0.7, -sz * 0.7, sz * 1.4, sz * 1.4);
            else { ctx.moveTo(0, -sz); ctx.lineTo(sz, sz); ctx.lineTo(-sz, sz); ctx.closePath(); }
            ctx.stroke();
            ctx.restore();
          }
        }
      }
    }

    if (keepRunning) raf = requestAnimationFrame(renderFrame);
  }

  function kick() {
    if (!raf && !document.hidden) raf = requestAnimationFrame(renderFrame);
  }

  document.addEventListener('theme3dchange', () => {
    if (starGL) starGL._clearedFor3D = false;
    resize();
    kick();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    } else if (!document.hidden && ['dark', 'helloKitty', 'arizonaTea', 'spiderMan'].includes(skinId())) {
      kick();
    }
  });

  let touchReleaseTimer = 0;
  let lastTouchEvtTs = 0;

  function spawnSynthPulse(x, y) {
    if (fxMode() === 'off' || skinId() !== 'synthwave') return;
    synthPulses.push({ x, y, r: 10, maxR: 250, life: 1.0 });
    if (synthPulses.length > 6) synthPulses.shift();
    kick();
  }

  function handleTouchStartAt(x, y, now) {
    visualBus.publishPointerClick(x, y, W, H);
    if (fxMode() === 'off') return;
    clearTimeout(touchReleaseTimer);
    if (!pointerInside || tuxCloth.depth < 0.08) { tuxCloth.x = x; tuxCloth.y = y; tuxCloth.init = true; }
    if (!pointerInside || quilt.depth < 0.08) { quilt.x = x; quilt.y = y; quilt.init = true; }
    mx = x; my = y;
    prevMx = x; prevMy = y;
    vx = 0; vy = 0;
    pointerInside = true;
    lastMoveTime = now;
    spawnSynthPulse(x, y);
    spawnSpideyClickBurst(x, y);
    // Gentle tap-down impulse so even a single tap spawns watercolor/ink/cream/hex/constellation/cloth feedback
    pendingDx = 5.5;
    pendingDy = 3.8;
    pendingNow = now;
    pendingMove = true;
    kick();
  }

  function handleMoveAt(x, y, now) {
    if (prevMx < 0) { prevMx = x; prevMy = y; }
    const dx = x - prevMx, dy = y - prevMy;
    visualBus.publishPointerMove(x, y, dx, dy, W, H);
    if (fxMode() === 'off') { prevMx = x; prevMy = y; return; }
    clearTimeout(touchReleaseTimer);
    vx = dx; vy = dy;
    mx = x; my = y;
    prevMx = x; prevMy = y;
    pointerInside = true;
    lastMoveTime = now;
    pendingDx += dx;
    pendingDy += dy;
    pendingNow = now;
    pendingMove = true;
    kick();
  }

  const scheduleTouchRelease = e => {
    if (e && e.touches && e.touches.length > 0) return;
    clearTimeout(touchReleaseTimer);
    prevMx = -999; prevMy = -999;
    visualBus.publishPointerLeave();
    // Hold ~850ms so quick phone taps visibly complete their bloom/press/glow before smoothly settling to 0% idle
    touchReleaseTimer = setTimeout(() => {
      pointerInside = false;
      pendingMove = false; pendingDx = 0; pendingDy = 0;
      kick();
    }, 850);
  };

  // Capture-phase window listeners guarantee touch & pointer events ALWAYS reach FX on phones/tablets
  // (never blocked by child stopPropagation or cancelled by native scroll!)
  window.addEventListener(
    'touchstart',
    e => {
      if (!e.touches.length) return;
      const now = performance.now();
      lastTouchEvtTs = now;
      handleTouchStartAt(e.touches[0].clientX, e.touches[0].clientY, now);
    },
    { passive: true, capture: true }
  );
  window.addEventListener(
    'touchmove',
    e => {
      if (!e.touches.length) return;
      const now = performance.now();
      lastTouchEvtTs = now;
      handleMoveAt(e.touches[0].clientX, e.touches[0].clientY, now);
    },
    { passive: true, capture: true }
  );
  window.addEventListener('touchend', scheduleTouchRelease, { passive: true, capture: true });
  window.addEventListener('touchcancel', scheduleTouchRelease, { passive: true, capture: true });

  window.addEventListener(
    'pointerdown',
    e => {
      const now = performance.now();
      if (e.pointerType !== 'touch') {
        visualBus.publishPointerClick(e.clientX, e.clientY, W, H);
        spawnSynthPulse(e.clientX, e.clientY);
        spawnSpideyClickBurst(e.clientX, e.clientY);
        return;
      }
      if (now - lastTouchEvtTs < 80) return; // already handled by TouchEvent
      handleTouchStartAt(e.clientX, e.clientY, now);
    },
    { passive: true, capture: true }
  );
  let lastPtrMoveTs = 0;
  window.addEventListener(
    'pointermove',
    e => {
      const now = performance.now();
      if (e.pointerType === 'touch' && now - lastTouchEvtTs < 80) return;
      lastPtrMoveTs = now;
      handleMoveAt(e.clientX, e.clientY, now);
    },
    { passive: true, capture: true }
  );
  // Desktop mousemove fallback for browsers/drivers/extensions that emit mousemove without pointermove
  window.addEventListener(
    'mousemove',
    e => {
      const now = performance.now();
      if (now - lastPtrMoveTs < 24 || now - lastTouchEvtTs < 120) return;
      handleMoveAt(e.clientX, e.clientY, now);
    },
    { passive: true, capture: true }
  );
  window.addEventListener('pointerup', e => {
    if (e.pointerType !== 'touch') return;
    if (performance.now() - lastTouchEvtTs < 80) return;
    scheduleTouchRelease(null);
  }, { passive: true, capture: true });
  document.addEventListener('pointerleave', e => {
    if (e.pointerType === 'touch') return;
    pointerInside = false;
    visualBus.publishPointerLeave();
    pendingMove = false; pendingDx = 0; pendingDy = 0;
    prevMx = -999; prevMy = -999;
    kick();
  });

  // Audio -> Cursor FX bridge: reacts to beat downbeats ONLY during active playback
  // (0% idle CPU when paused and pointer is still!)
  visualBus.subscribeBeat(audio => {
    if (fxMode() === 'off' || document.hidden || !audio.isPlaying) return;
    const skin = skinId();
    const bx = pointerInside && mx >= 0 ? mx : W * (0.2 + Math.random() * 0.6);
    const by = pointerInside && my >= 0 ? my : H * (0.22 + Math.random() * 0.56);
    if (skin === 'arizonaTea') {
      if (petals.length < 36) {
        petals.push({
          kind: 'sakura', x: bx + (Math.random() - 0.5) * 40, y: by - 10,
          vx: (Math.random() - 0.5) * 1.4, vy: 0.45 + Math.random() * 0.7,
          rot: Math.random() * Math.PI * 2, vr: (Math.random() - 0.5) * 0.08,
          s: 6 + Math.random() * 5, life: 1,
        });
      }
      if (ripples.length < 14) {
        ripples.push({ x: bx, y: by, r: 8, maxR: 80 + audio.low * 65, life: 0.85, col: '#5ec6b6' });
      }
      azCan.react = Math.min(1, azCan.react + 0.25 + audio.low * 0.35);
      kick();
    } else if (skin === 'default') {
      if (petals.length < 28) {
        petals.push({
          kind: 'komorebi', x: bx + (Math.random() - 0.5) * 90, y: by + (Math.random() - 0.5) * 70,
          vx: (Math.random() - 0.5) * 0.45, vy: (Math.random() - 0.5) * 0.35,
          rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.02,
          s: 22 + audio.low * 24, warm: Math.random() > 0.25, life: 1,
        });
      }
      kick();
    } else if (skin === 'tuxedo') {
      if (petals.length < 28) {
        petals.push({
          kind: 'goldMote', x: bx + (Math.random() - 0.5) * 70, y: by + (Math.random() - 0.5) * 50,
          vx: (Math.random() - 0.5) * 0.6, vy: -0.35 - Math.random() * 0.5,
          rot: 0, vr: 0, s: 2.2 + audio.high * 2.5, life: 1,
        });
      }
      kick();
    } else if (skin === 'synthwave') {
      synthPulses.push({ x: bx, y: by, r: 14, maxR: 150 + audio.low * 110, life: 0.78 });
      if (synthPulses.length > 6) synthPulses.shift();
      kick();
    } else if (skin === 'dark') {
      const idx = pointerInside && mx >= 0 ? activeConstIdx : Math.floor(Math.random() * CONSTELLATIONS.length);
      if (idx >= 0 && idx < constGlow.length) {
        constGlow[idx] = Math.min(1, Math.max(constGlow[idx], 0.55 + audio.low * 0.45));
      }
      kick();
    } else if (skin === 'hiVis' || skin === 'colorblind') {
      if (ripples.length < 12) {
        ripples.push({
          x: bx, y: by, r: 10, maxR: 95 + audio.low * 70, life: 0.75,
          col: skin === 'hiVis' ? '#eeff00' : '#0072B2',
        });
      }
      kick();
    } else if (skin === 'nierAutomata') {
      if (ripples.length < 12) {
        ripples.push({ x: bx, y: by, r: 8, maxR: 62 + audio.low * 48, col: '#b84a39', diamond: true, life: 0.85 });
      }
      if (petals.length < 28) {
        petals.push({
          kind: 'yorhaTick', x: bx + (Math.random() - 0.5) * 44, y: by + (Math.random() - 0.5) * 44,
          vx: (Math.random() - 0.5) * 0.5, vy: -0.4 - Math.random() * 0.35,
          rot: 0, vr: 0, s: 5 + audio.high * 4, life: 0.9,
        });
      }
      kick();
    } else if (skin === 'evangelion01') {
      const [hq, hr] = pixelToHex(bx, by, 36);
      hexCells.set(hexKey(hq, hr), { q: hq, r: hr, life: 1, coral: audio.low > 0.35 });
      if (ripples.length < 12) {
        ripples.push({ x: bx, y: by, r: 10, maxR: 96 + audio.low * 68, col: '#ff8c1a', oct: true, life: 0.95 });
      }
      kick();
    } else if (skin === 'spiderMan') {
      if (ripples.length < 10) {
        ripples.push({ x: bx, y: by, r: 10, maxR: 64 + audio.low * 48, col: '#c41624', spideySense: true, life: 0.8 });
      }
      if (audio.low > 0.28) {
        addSpideySplat(bx, by, 0.85 + audio.low * 0.4);
      }
      kick();
    } else if (skin === 'helloKitty') {
      if (petals.length < 32) {
        const spCols = ['#ff2e88', '#ffd22b', '#38c4ff', '#ffffff'];
        petals.push({
          kind: 'sparkle', x: bx + (Math.random() - 0.5) * 54, y: by + (Math.random() - 0.5) * 40,
          vx: (Math.random() - 0.5) * 0.65, vy: -0.55 - Math.random() * 0.5,
          rot: Math.random() * Math.PI * 0.5, vr: 0.04,
          s: 7 + audio.high * 6, col: spCols[Math.floor(Math.random() * spCols.length)], life: 1,
        });
      }
      kick();
    } else if (skin === 'iceCream') {
      if (creamSmears.length < 48) {
        const spCols = ['#ff4f9a', '#ffd23f', '#38d9a9', '#5cc8ff', '#a855f7'];
        const sx = bx + (Math.random() - 0.5) * 60;
        const sy = by + (Math.random() - 0.5) * 44;
        creamSmears.push({
          x: sx, y: sy, px: sx, py: sy,
          w: 14 + audio.low * 8,
          fill: '#ff82b2', hi: '#ffe3ee',
          life: 0.9,
          spr: [
            { ox: (Math.random() - 0.5) * 18, oy: (Math.random() - 0.5) * 18, rot: Math.random() * Math.PI, col: spCols[Math.floor(Math.random() * spCols.length)] },
            { ox: (Math.random() - 0.5) * 22, oy: (Math.random() - 0.5) * 22, rot: Math.random() * Math.PI, col: spCols[Math.floor(Math.random() * spCols.length)] },
          ],
        });
      }
      kick();
    }
  });

  const onDarkScroll = () => {
    if (skinId() === 'dark' && fxMode() !== 'off') {
      darkScrollTarget = readDarkScrollPx();
      kick();
    }
  };
  window.addEventListener('scroll', onDarkScroll, { passive: true });
  darkScrollEl?.addEventListener('scroll', onDarkScroll, { passive: true });

  new MutationObserver(() => {
    randColsDirty = true;
    frameRectsDirty = true;
    kick();
  }).observe(document.body, { attributes: true, attributeFilter: ['data-plate', 'data-skin', 'data-interaction-fx', 'data-random-fx'] });
  if (['dark', 'helloKitty', 'arizonaTea', 'spiderMan'].includes(skinId())) kick();
}

/** 3. Theme-Native Selection Lock-On Animation (strictly on frame rim & corner badge) */
export function playSelectionLock(frameEl) {
  if (!frameEl || fxMode() === 'off') return;
  const r = frameEl.getBoundingClientRect();
  if (!r.width || !r.height) return;

  const skin = skinId();
  const ring = document.createElement('div');
  ring.className = 'abgLockRing';
  ring.style.left = `${r.left}px`;
  ring.style.top = `${r.top}px`;
  ring.style.width = `${r.width}px`;
  ring.style.height = `${r.height}px`;

  const styles = {
    gundam:     { border: '2.5px solid #58ecff', boxShadow: '0 0 0 2px #f2bd24', kf: [{ transform: 'scale(1.06)', opacity: 0.95 }, { transform: 'scale(1)', opacity: 0 }], dur: 220 },
    dark:       { border: '2px solid #88cfff', boxShadow: '0 0 16px #88cfff88', kf: [{ transform: 'scale(1.04)', opacity: 0.95 }, { transform: 'scale(1)', opacity: 0 }], dur: 200 },
    comicBook:  { border: '3px solid #141418', boxShadow: '0 0 0 3px #ffd428', kf: [{ transform: 'scale(.94) rotate(-1deg)', opacity: 1 }, { transform: 'scale(1.05)', opacity: 0 }], dur: 250 },
    manga:      { border: '2.5px solid #d41335', boxShadow: '4px 0 0 #141418', kf: [{ transform: 'translateX(8px) skewX(-3deg)', opacity: 1 }, { transform: 'scale(1.03)', opacity: 0 }], dur: 210 },
    arizonaTea: { border: '2.5px solid #ff5c99', boxShadow: '0 0 0 2px #f5d572', kf: [{ transform: 'scale(.97)', opacity: 0.95 }, { transform: 'scale(1.06)', opacity: 0 }], dur: 300 },
    beach:      { border: '2.5px solid #29c6c4', boxShadow: '0 0 14px #90e6dc99', kf: [{ transform: 'scale(1)', opacity: 0.9 }, { transform: 'scale(1.09)', opacity: 0 }], dur: 340 },
    tuxedo:       { border: '2px solid #e8bd68', boxShadow: '0 0 14px #e8bd6877', kf: [{ transform: 'scale(1.02)', opacity: 0.95 }, { transform: 'scale(1)', opacity: 0 }], dur: 280 },
    nierAutomata: { border: '2px solid #454138', boxShadow: '0 0 0 2px #b84a39', kf: [{ transform: 'scale(1.05)', opacity: 0.95 }, { transform: 'scale(1)', opacity: 0 }], dur: 210 },
    evangelion01: { border: '2.5px solid #ff8c1a', boxShadow: '0 0 16px #7dff3b88', kf: [{ transform: 'scale(0.95)', opacity: 1 }, { transform: 'scale(1.08)', opacity: 0 }], dur: 240 },
    spiderMan:    { border: '2.5px solid #c41624', boxShadow: '0 0 0 2px #123c8a', kf: [{ transform: 'scale(0.94)', opacity: 1 }, { transform: 'scale(1.06)', opacity: 0 }], dur: 230 },
  };
  const cfg = styles[skin] || {
    border: '2.5px solid var(--Main, #78eed5)',
    boxShadow: '0 0 14px color-mix(in srgb, var(--Main, #78eed5) 45%, transparent)',
    kf: [{ transform: 'scale(.98)', opacity: 0.95 }, { transform: 'scale(1.06)', opacity: 0 }],
    dur: 260,
  };
  ring.style.border = cfg.border;
  ring.style.boxShadow = cfg.boxShadow;
  document.body.append(ring);
  const a = ring.animate(cfg.kf, { duration: cfg.dur, easing: 'cubic-bezier(.16,1,.3,1)' });
  a.finished.finally(() => ring.remove());
}

/** 3B. Theme-Native Selection Glide Traveler (flies along a curved arc from prev tile to next tile!) */
export function playSelectionGlide(fromEl, toEl, dir = 1) {
  if (!toEl || fxMode() === 'off') return;
  const r2 = toEl.getBoundingClientRect();
  if (!r2.width || !r2.height) return;

  // Subtle arrival micro-pop on the newly selected tile
  toEl.classList.remove('is-select-arrive');
  void toEl.offsetWidth;
  toEl.classList.add('is-select-arrive');
  setTimeout(() => toEl.classList.remove('is-select-arrive'), 260);

  const r1 = fromEl && fromEl !== toEl ? fromEl.getBoundingClientRect() : null;
  if (!r1 || !r1.width || !r1.height) {
    playSelectionLock(toEl);
    return;
  }

  const skin = skinId();
  const traveler = document.createElement('div');
  traveler.className = 'abgSelectTraveler';
  document.body.append(traveler);

  const dx = r2.left - r1.left;
  const dy = r2.top - r1.top;
  const dist = Math.hypot(dx, dy);
  const isRigid = ['gundam', 'hiVis', 'colorblind', 'tuxedo', 'dark'].includes(skin);
  const arcLift = isRigid ? 0 : Math.min(24, Math.max(8, dist * 0.08)) * (dy === 0 ? -1 : 0.6);
  const tilt = skin === 'comicBook' ? dir * 3.5 : skin === 'manga' ? dir * -4.0 : isRigid ? 0 : dir * 1.8;
  const dur = skin === 'hiVis' ? 150 : skin === 'gundam' ? 190 : skin === 'tuxedo' ? 270 : 235;
  const ease = isRigid ? 'cubic-bezier(.16,1,.26,1)' : 'cubic-bezier(.22,1.16,.36,1)';

  const midX = r1.left + dx * 0.52;
  const midY = r1.top + dy * 0.52 + arcLift;
  const midW = (r1.width + r2.width) * 0.5 + (Math.abs(dx) > Math.abs(dy) ? 14 : -4);
  const midH = (r1.height + r2.height) * 0.5 + (Math.abs(dy) > Math.abs(dx) ? 12 : -4);

  const anim = traveler.animate(
    [
      {
        transform: `translate3d(${r1.left.toFixed(1)}px, ${r1.top.toFixed(1)}px, 0) scale(1)`,
        width: `${r1.width.toFixed(1)}px`,
        height: `${r1.height.toFixed(1)}px`,
        opacity: 0.92,
      },
      {
        transform: `translate3d(${midX.toFixed(1)}px, ${midY.toFixed(1)}px, 0) rotate(${tilt}deg) scale(1.03)`,
        width: `${Math.max(24, midW).toFixed(1)}px`,
        height: `${Math.max(24, midH).toFixed(1)}px`,
        opacity: 0.96,
        offset: 0.48,
      },
      {
        transform: `translate3d(${r2.left.toFixed(1)}px, ${r2.top.toFixed(1)}px, 0) scale(1.02)`,
        width: `${r2.width.toFixed(1)}px`,
        height: `${r2.height.toFixed(1)}px`,
        opacity: 0.88,
        offset: 0.84,
      },
      {
        transform: `translate3d(${r2.left.toFixed(1)}px, ${r2.top.toFixed(1)}px, 0) scale(1.05)`,
        width: `${r2.width.toFixed(1)}px`,
        height: `${r2.height.toFixed(1)}px`,
        opacity: 0,
      },
    ],
    { duration: dur, easing: ease }
  );
  anim.finished.finally(() => traveler.remove());
}

/** 4. Smooth "Magnetic" Keyboard Focus Ring Glide */
export function initMagneticFocus(selector = 'button, select, input, .beat-square') {
  let glide = document.getElementById('abgFocusGlide');
  if (!glide) {
    glide = document.createElement('div');
    glide.id = 'abgFocusGlide';
    glide.setAttribute('aria-hidden', 'true');
    document.body.append(glide);
  }
  let hideTimer = 0;

  function moveTo(el) {
    if (!el || fxMode() === 'off' || document.body.classList.contains('is-touch')) {
      glide.classList.remove('is-active');
      return;
    }
    if (typeof el.matches === 'function' && !el.matches(':focus-visible')) {
      glide.classList.remove('is-active');
      return;
    }
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    glide.style.width = `${r.width + 6}px`;
    glide.style.height = `${r.height + 6}px`;
    glide.style.transform = `translate3d(${(r.left - 3).toFixed(1)}px, ${(r.top - 3).toFixed(1)}px, 0)`;
    glide.classList.add('is-active');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => glide.classList.remove('is-active'), 1600);
  }

  document.addEventListener('focusin', e => {
    const el = e.target?.closest?.(selector);
    if (el) moveTo(el);
  });

  return { moveTo, hide: () => glide.classList.remove('is-active') };
}
