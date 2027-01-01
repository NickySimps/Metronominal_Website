/**
 * theme3DStage.js
 * Zero-Lag Hybrid 3D Scene Engine (v270):
 *  - Layer 1 (1 draw call, raw WebGL2): Full-screen procedural 3D World Backdrop
 *    (#theme-3d-stage-canvas at z-index: 1) with 18 bespoke theme worlds, moving spotlights,
 *    horizon landmarks, perspective floors, and automatic WebGL2 context-loss recovery.
 *  - Layer 2 (ZERO scroll/tilt lag — 100% Native GPU Compositor preserve-3d):
 *    True 5-face 3D extruded beat cuboids (.d3-beat-walls: bottom, top, left, right walls,
 *    cursor-tracked directional specular glaze, and theme-specific 3D hit flair bursts)
 *    mounted DIRECTLY inside each .beat-square child of .bar-visual!
 *    Because they share the exact same GPU compositor layer and perspective matrix as .track
 *    and .bar-visual, they are physically impossible to lag or detach during 120Hz scrolling,
 *    touch flings, 3D deck tilt, track folding, FLIP drag-reorder, or modal/menu overlays.
 *  - Zero external dependencies, zero GPU/CPU overhead at 0% (Off), and zero fake audio bounce.
 */

import AppState from './appState.js';
import visualBus from './visualBus.js';

const STORAGE_KEY = 'metronominal3DDepth';
const LOCK_STORAGE_KEY = 'metronominal3DLockTilt';

const PRESETS = [
  { val: 0, label: 'Off' },
  { val: 35, label: 'Subtle' },
  { val: 70, label: 'Studio' },
  { val: 100, label: 'Full 3D' },
];

// Theme IDs mapped directly to GPU shader uniform uTheme + lighting & flair profiles
const THEME_PROFILES = {
  default:      { id: 0,  flair: 'ring',    skyTop: [0.76, 0.95, 0.82], skyBot: [0.92, 0.99, 0.93], floor: [0.46, 0.34, 0.21], grid: [0.10, 0.62, 0.26], rim: [0.96, 0.62, 0.04], fill: [0.13, 0.77, 0.37] },
  synthwave:    { id: 1,  flair: 'laser',   skyTop: [0.04, 0.01, 0.12], skyBot: [0.18, 0.03, 0.32], floor: [0.05, 0.01, 0.14], grid: [0.00, 0.96, 1.00], rim: [1.00, 0.16, 0.83], fill: [0.00, 0.96, 1.00] },
  evangelion01: { id: 2,  flair: 'octagon', skyTop: [0.20, 0.06, 0.42], skyBot: [0.38, 0.13, 0.64], floor: [0.24, 0.08, 0.48], grid: [1.00, 0.54, 0.12], rim: [1.00, 0.48, 0.04], fill: [0.55, 1.00, 0.18] },
  spiderMan:    { id: 3,  flair: 'silk',    skyTop: [0.03, 0.08, 0.20], skyBot: [0.09, 0.20, 0.42], floor: [0.04, 0.10, 0.22], grid: [0.40, 0.72, 1.00], rim: [0.92, 0.12, 0.18], fill: [0.16, 0.48, 1.00] },
  nierAutomata: { id: 4,  flair: 'ring',    skyTop: [0.79, 0.76, 0.68], skyBot: [0.88, 0.86, 0.78], floor: [0.72, 0.69, 0.60], grid: [0.34, 0.32, 0.27], rim: [0.85, 0.70, 0.32], fill: [0.78, 0.72, 0.54] },
  iceCream:     { id: 5,  flair: 'star',    skyTop: [0.98, 0.89, 0.80], skyBot: [0.96, 0.85, 0.74], floor: [0.88, 0.72, 0.50], grid: [0.68, 0.44, 0.20], rim: [0.48, 0.92, 0.82], fill: [1.00, 0.58, 0.78] },
  helloKitty:   { id: 6,  flair: 'star',    skyTop: [1.00, 0.86, 0.93], skyBot: [1.00, 0.93, 0.97], floor: [1.00, 0.82, 0.90], grid: [1.00, 0.42, 0.66], rim: [0.45, 0.78, 1.00], fill: [1.00, 0.42, 0.66] },
  beach:        { id: 7,  flair: 'ring',    skyTop: [0.56, 0.85, 0.98], skyBot: [0.99, 0.88, 0.66], floor: [0.05, 0.58, 0.74], grid: [0.45, 0.92, 0.98], rim: [1.00, 0.52, 0.32], fill: [0.06, 0.76, 0.86] },
  dark:         { id: 8,  flair: 'star',    skyTop: [0.02, 0.04, 0.09], skyBot: [0.05, 0.09, 0.20], floor: [0.03, 0.05, 0.11], grid: [0.48, 0.76, 1.00], rim: [0.99, 0.88, 0.28], fill: [0.36, 0.66, 1.00] },
  gundam:       { id: 9,  flair: 'laser',   skyTop: [0.82, 0.86, 0.91], skyBot: [0.92, 0.94, 0.97], floor: [0.76, 0.80, 0.85], grid: [0.00, 0.36, 0.72], rim: [0.92, 0.10, 0.15], fill: [0.00, 0.40, 0.82] },
  hiVis:        { id: 10, flair: 'octagon', skyTop: [0.04, 0.05, 0.04], skyBot: [0.09, 0.11, 0.06], floor: [0.05, 0.06, 0.05], grid: [0.94, 1.00, 0.00], rim: [0.00, 1.00, 1.00], fill: [0.00, 1.00, 0.40] },
  tuxedo:       { id: 11, flair: 'star',    skyTop: [0.88, 0.86, 0.82], skyBot: [0.95, 0.94, 0.90], floor: [0.14, 0.14, 0.17], grid: [0.83, 0.69, 0.22], rim: [0.78, 0.12, 0.15], fill: [0.83, 0.69, 0.22] },
  pastel:       { id: 12, flair: 'star',    skyTop: [0.94, 0.90, 1.00], skyBot: [0.99, 0.94, 0.98], floor: [0.92, 0.88, 0.98], grid: [0.72, 0.52, 0.94], rim: [0.24, 0.75, 0.98], fill: [0.76, 0.54, 0.98] },
  colorblind:   { id: 13, flair: 'ring',    skyTop: [0.92, 0.95, 0.98], skyBot: [0.97, 0.98, 0.99], floor: [0.86, 0.90, 0.94], grid: [0.00, 0.45, 0.70], rim: [0.84, 0.37, 0.00], fill: [0.00, 0.45, 0.70] },
  comicBook:    { id: 14, flair: 'laser',   skyTop: [1.00, 0.95, 0.80], skyBot: [1.00, 0.98, 0.90], floor: [0.98, 0.91, 0.68], grid: [0.08, 0.08, 0.10], rim: [0.14, 0.38, 0.92], fill: [0.88, 0.12, 0.28] },
  manga:        { id: 15, flair: 'laser',   skyTop: [0.92, 0.92, 0.93], skyBot: [0.98, 0.98, 0.98], floor: [0.88, 0.88, 0.90], grid: [0.08, 0.08, 0.10], rim: [0.86, 0.08, 0.24], fill: [0.35, 0.35, 0.40] },
  arizonaTea:   { id: 16, flair: 'star',    skyTop: [0.78, 0.94, 0.92], skyBot: [0.92, 0.98, 0.96], floor: [0.66, 0.88, 0.85], grid: [0.08, 0.56, 0.52], rim: [0.95, 0.45, 0.72], fill: [0.08, 0.72, 0.65] },
  random:       { id: 17, flair: 'ring',    skyTop: [0.10, 0.10, 0.16], skyBot: [0.18, 0.16, 0.26], floor: [0.12, 0.12, 0.18], grid: [0.40, 0.80, 0.96], rim: [0.96, 0.25, 0.37], fill: [0.22, 0.74, 0.97] },
};

/* ============================================================================
 * GLSL SHADERS — Single Draw Call Full-Screen Procedural 3D World Backdrop
 * ========================================================================== */
const WORLD_VS = `#version 300 es
precision highp float;
const vec2 POS[4] = vec2[4](vec2(-1.0,-1.0), vec2(1.0,-1.0), vec2(-1.0,1.0), vec2(1.0,1.0));
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const WORLD_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform vec2 uRes;
uniform float uTime;
uniform float uDepth;
uniform float uTheme;
uniform float uAudio;
uniform float uLow;
uniform vec2 uLight;
uniform vec3 uSkyTop;
uniform vec3 uSkyBot;
uniform vec3 uFloorCol;
uniform vec3 uGridCol;
uniform vec3 uRimCol;
uniform vec3 uFillCol;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

// Crisp layered conifer pine silhouette height for Pistachio 3D forest
float pineCanopy(float x, float freq, float seed) {
  float id = floor(x * freq);
  float fx = fract(x * freq) - 0.5;
  float h = 0.07 + hash21(vec2(id, seed)) * 0.15;
  float trunkX = (hash21(vec2(id + 13.0, seed)) - 0.5) * 0.25;
  float dx = abs(fx - trunkX);
  // Tiered jagged pine boughs
  float tier = fract(dx * 5.0) * 0.018;
  return max(0.0, h - dx * 0.42 - tier);
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / max(1.0, uRes.y);
  float tid = floor(uTheme + 0.5);

  vec2 camShift = (uLight - 0.5) * vec2(0.32, 0.18) * uDepth;
  float horizon = 0.06 - camShift.y * 0.55;

  float skyT = clamp((p.y - horizon) * 1.85 + 0.25, 0.0, 1.0);
  vec3 col = mix(uSkyBot, uSkyTop, skyT);

  vec2 lightP = (uLight - 0.5) * vec2(uRes.x / max(1.0, uRes.y), 1.0);
  float spot = exp(-length(p - vec2(lightP.x * 0.6, horizon + 0.26)) * 2.4);
  col += uRimCol * spot * (0.20 + uAudio * 0.26) * uDepth;

  // Dynamic horizon height offset (used for rolling hills in Ice Cream, mountains, etc.)
  float localHorizon = horizon;
  if (tid == 5.0) {
    // Ice Cream: rolling 3D waffle-cone hill ridge line!
    float hx = p.x + camShift.x * 0.65;
    localHorizon = horizon + 0.045 * sin(hx * 3.8 + 0.4) + 0.025 * cos(hx * 7.2 - 0.7);
  }

  // ========================================================================
  // 18 BESPOKE 3D THEME SKY & HORIZON WORLDS
  // ========================================================================
  if (tid == 0.0) {
    // PISTACHIO: Sunlit 3D Layered Conifer Forest + Golden Komorebi God-Rays!
    vec2 sunPos = vec2(0.24 - camShift.x * 0.35, horizon + 0.34);
    float sr = length(p - sunPos);
    col += vec3(1.0, 0.96, 0.72) * (smoothstep(0.11, 0.07, sr) * 0.85 + exp(-sr * 3.8) * 0.42);
    // Diagonal forest sunbeams (komorebi)
    float rayCoord = (p.x - sunPos.x) * 6.5 - (p.y - sunPos.y) * 3.2;
    float rays = pow(0.5 + 0.5 * sin(rayCoord * 2.4 + sin(rayCoord * 0.9)), 3.0);
    col += vec3(1.0, 0.96, 0.74) * rays * smoothstep(0.95, 0.0, sr) * (0.16 + uAudio * 0.14);

    // Layer 1: Far misty pine mountain ridge
    float farH = horizon + 0.10 + 0.045 * sin((p.x + camShift.x * 0.2) * 3.4) + pineCanopy(p.x + camShift.x * 0.22, 16.0, 1.0) * 0.55;
    if (p.y < farH && p.y > horizon - 0.05) col = mix(col, vec3(0.32, 0.56, 0.38), 0.65);
    // Layer 2: Mid-distance rich emerald pine forest
    float midH = horizon + 0.03 + pineCanopy(p.x + camShift.x * 0.48, 9.5, 4.0) * 0.95;
    if (p.y < midH && p.y > horizon - 0.05) {
      float rimLit = smoothstep(midH - 0.02, midH, p.y);
      col = mix(vec3(0.12, 0.38, 0.19), vec3(0.36, 0.68, 0.34), rimLit * 0.7);
    }
    // Layer 3: Flanking foreground forest pine silhouettes framing left & right edges!
    if (abs(p.x) > 0.36) {
      float nearH = horizon + 0.06 + pineCanopy(p.x + camShift.x * 0.85, 5.2, 9.0) * 1.45;
      if (p.y < nearH && p.y > horizon - 0.06) {
        col = mix(col, vec3(0.07, 0.24, 0.12), smoothstep(0.36, 0.52, abs(p.x)));
      }
    }
    // Floating sunlit forest pollen motes
    vec2 muv = (p + vec2(camShift.x * 0.4, -uTime * 0.04)) * 18.0;
    float mrnd = hash21(floor(muv));
    if (mrnd > 0.90 && p.y > horizon) {
      col += vec3(1.0, 0.96, 0.62) * smoothstep(0.22, 0.0, length(fract(muv) - 0.5)) * 0.55;
    }

  } else if (tid == 1.0) {
    // SYNTHWAVE: Segmented Outrun Sun, Twin Lasers & 3D Wireframe Mountains!
    vec2 sp = p - vec2(-camShift.x * 0.45, horizon + 0.22);
    float sr = length(sp);
    if (sr < 0.24) {
      float stripes = step(0.18, fract(sp.y * 28.0 - uTime * 0.25));
      float cut = sp.y > 0.02 ? 1.0 : stripes;
      vec3 sunCol = mix(vec3(1.0, 0.16, 0.65), vec3(1.0, 0.84, 0.22), clamp((sp.y + 0.22) * 2.4, 0.0, 1.0));
      col = mix(col, sunCol, cut * 0.94);
    }
    col += vec3(1.0, 0.18, 0.72) * exp(-sr * 5.0) * (0.44 + uLow * 0.36);
    for (float s = -1.0; s <= 1.0; s += 2.0) {
      float ang = s * 0.42 + sin(uTime * 0.65 + s) * 0.18;
      vec2 bp = p - vec2(s * 0.62 - camShift.x, horizon - 0.04);
      float dBeam = abs(bp.x * cos(ang) - bp.y * sin(ang));
      col += (s < 0.0 ? uFillCol : uRimCol) * exp(-dBeam * 22.0) * (0.22 + uAudio * 0.35);
    }
    // Wireframe Outrun mountain range flanking the central sun valley
    float mx = p.x + camShift.x * 0.4;
    float valley = smoothstep(0.12, 0.46, abs(mx));
    float mH = horizon + valley * (0.14 + 0.10 * abs(sin(mx * 5.5)) + 0.05 * sin(mx * 13.0));
    if (p.y < mH && p.y > horizon - 0.02) {
      vec3 mCol = vec3(0.06, 0.02, 0.16);
      float ridgeLine = smoothstep(0.012, 0.0, abs(p.y - mH));
      float wire = smoothstep(0.02, 0.0, abs(fract(mx * 14.0 + p.y * 10.0) - 0.5));
      col = mCol + uFillCol * (ridgeLine * 0.95 + wire * 0.25);
    }

  } else if (tid == 2.0) {
    // ROBOT (EVA-01): Vivid Royal-Purple GeoFront Cavern, Launch Pylons & Octagonal AT-Field!
    // Rich Unit-01 purple atmospheric radial glow
    col += vec3(0.42, 0.12, 0.72) * exp(-length(p - vec2(0.0, horizon + 0.15)) * 1.6) * 0.38;
    // Giant rotating amber octagonal AT-Field rings
    vec2 rp = p - vec2(-camShift.x * 0.42, horizon + 0.14);
    float a = atan(rp.y, rp.x) + uTime * 0.22;
    float oct = cos(floor(0.5 + a / 0.785398) * 0.785398 - a) * length(rp);
    float rings = smoothstep(0.014, 0.0, abs(fract(oct * 7.2 - uLow * 0.25) - 0.5) - 0.02);
    float mask = smoothstep(0.62, 0.10, oct);
    col += vec3(1.0, 0.56, 0.10) * rings * mask * (0.72 + uLow * 0.58);
    // Flanking Unit-01 royal-purple armor pylons with neon acid-green & orange vents!
    float pxAbs = abs(p.x + camShift.x * 0.3);
    if (pxAbs > 0.52) {
      float pylon = smoothstep(0.52, 0.58, pxAbs);
      vec3 armor = vec3(0.28, 0.10, 0.52);
      float vent = smoothstep(0.012, 0.0, abs(fract(p.y * 11.0) - 0.5) - 0.04) * step(0.58, pxAbs) * step(pxAbs, 0.65);
      float trim = smoothstep(0.015, 0.0, abs(pxAbs - 0.54));
      col = mix(col, armor + vec3(0.55, 1.0, 0.18) * vent * 0.85 + vec3(1.0, 0.54, 0.10) * trim * 0.9, pylon * 0.88);
    }

  } else if (tid == 3.0) {
    // SPIDER: Multi-Depth 3D Manhattan Twilight Skyline + Shimmering Silk Web-Cables!
    // Far skyline silhouette
    float bxFar = floor((p.x + camShift.x * 0.25) * 14.0);
    float bhFar = horizon + 0.06 + hash21(vec2(bxFar, 3.0)) * 0.26;
    if (p.y < bhFar && p.y > horizon - 0.04) col = vec3(0.04, 0.09, 0.22);
    // Foreground Manhattan glass towers with lit golden office windows & red rooftop beacons
    float bx = floor((p.x + camShift.x * 0.52) * 8.5);
    float bh = horizon + 0.10 + hash21(vec2(bx, 7.0)) * 0.38;
    if (p.y < bh && p.y > horizon - 0.04 && abs(p.x) > 0.20) {
      vec3 bCol = vec3(0.05, 0.13, 0.28);
      vec2 wuv = fract(vec2((p.x + camShift.x * 0.52) * 42.0, p.y * 34.0));
      float winOn = step(0.52, hash21(vec2(floor((p.x + camShift.x * 0.52) * 42.0), floor(p.y * 34.0))));
      float winBox = step(0.22, wuv.x) * step(wuv.x, 0.78) * step(0.25, wuv.y) * step(wuv.y, 0.75);
      col = bCol + vec3(1.0, 0.86, 0.55) * winOn * winBox * 0.68;
    }
    // Blinking red aviation beacon on tall roofs
    float beaconX = (bx + 0.5) / 8.5 - camShift.x * 0.52;
    if (abs(p.x) > 0.22 && bh > horizon + 0.34) {
      float bDist = length(p - vec2(beaconX, bh + 0.015));
      col += vec3(1.0, 0.15, 0.20) * exp(-bDist * 60.0) * (0.6 + 0.4 * sin(uTime * 3.5 + bx));
    }
    // Twin catenary silk web strands arching across the Manhattan canyon
    float cat1 = abs(p.y - (horizon + 0.28 - 0.18 * (1.0 - p.x * p.x)));
    float cat2 = abs(p.y - (horizon + 0.19 - 0.12 * (1.0 - (p.x + 0.12) * (p.x + 0.12))));
    col += vec3(0.90, 0.96, 1.0) * (smoothstep(0.0045, 0.0, cat1) * 0.52 + smoothstep(0.0035, 0.0, cat2) * 0.34);

  } else if (tid == 4.0) {
    // AUTOMATA (YoRHa): Ruined Concrete Megacity Skyline + Tactical Bunker Hex Reticle!
    float rx = p.x + camShift.x * 0.3;
    float rid = floor(rx * 11.0);
    float rh = horizon + 0.06 + hash21(vec2(rid, 19.0)) * 0.24 * step(0.25, abs(rx));
    if (p.y < rh && p.y > horizon - 0.04) {
      float ruinCut = step(0.18, fract(rx * 11.0)) * step(fract(rx * 11.0), 0.88);
      if (ruinCut > 0.5) col = mix(col, vec3(0.56, 0.53, 0.45), 0.72);
    }
    vec2 ap = p - vec2(-camShift.x * 0.35, horizon + 0.16);
    float aa = atan(ap.y, ap.x);
    float hex = cos(floor(0.5 + aa / 1.0472) * 1.0472 - aa) * length(ap);
    float hRing = smoothstep(0.012, 0.0, abs(hex - 0.26)) + smoothstep(0.008, 0.0, abs(hex - 0.40)) * 0.72;
    float crossHair = (smoothstep(0.0045, 0.0, abs(ap.y)) + smoothstep(0.0045, 0.0, abs(ap.x))) * smoothstep(0.58, 0.05, length(ap));
    col = mix(col, vec3(0.72, 0.29, 0.22), clamp((hRing * 0.8 + crossHair * 0.34) * (0.85 + uAudio * 0.5), 0.0, 0.85));

  } else if (tid == 5.0) {
    // ICE CREAM: Dreamy Sherbet Clouds, Giant Pastel Scoops & Rolling Golden Waffle-Cone Hills!
    // Soft pastel clouds in upper sky
    float cl = vnoise((p + vec2(camShift.x * 0.15, 0.0)) * vec2(4.5, 6.5));
    col = mix(col, vec3(1.0, 0.97, 0.98), smoothstep(0.52, 0.78, cl) * step(horizon + 0.10, p.y) * 0.55);

    // Distant rolling waffle-cone hill #1 (lighter golden toasted cone)
    float h1x = p.x + camShift.x * 0.28;
    float hill1 = horizon + 0.15 + 0.065 * sin(h1x * 3.1 + 1.2) + 0.03 * cos(h1x * 6.4);
    // Giant pastel strawberry & mint ice-cream scoops perched on hill peaks!
    vec2 sc1 = vec2(-0.42 - camShift.x * 0.3, horizon + 0.23);
    vec2 sc2 = vec2( 0.46 - camShift.x * 0.3, horizon + 0.21);
    float dSc1 = length(p - sc1);
    float dSc2 = length(p - sc2);
    if (dSc1 < 0.14 && p.y > horizon + 0.11) {
      float sh = clamp(dot(normalize(vec3(p - sc1, 0.12)), normalize(vec3(-0.4, 0.6, 0.7))), 0.0, 1.0);
      col = mix(vec3(0.96, 0.48, 0.68), vec3(1.0, 0.82, 0.90), sh);
    }
    if (dSc2 < 0.12 && p.y > horizon + 0.10) {
      float sh = clamp(dot(normalize(vec3(p - sc2, 0.12)), normalize(vec3(-0.4, 0.6, 0.7))), 0.0, 1.0);
      col = mix(vec3(0.42, 0.86, 0.74), vec3(0.84, 1.0, 0.94), sh);
    }
    if (p.y < hill1 && p.y > localHorizon - 0.02) {
      // Crisp 45-degree diamond waffle grid across the distant golden hill!
      vec2 wRot = vec2(h1x + p.y, h1x - p.y) * 18.0;
      vec2 wg = abs(fract(wRot) - 0.5);
      float wLine = smoothstep(0.11, 0.03, min(wg.x, wg.y));
      float hillShade = clamp((p.y - localHorizon) * 4.5, 0.0, 1.0);
      vec3 coneBase = mix(vec3(0.84, 0.62, 0.36), vec3(0.94, 0.76, 0.48), hillShade);
      col = mix(coneBase, vec3(0.64, 0.40, 0.18), wLine * 0.52);
    }

  } else if (tid == 6.0) {
    // HELLO KITTY: Dreamy Kawaii Sky with Floating Pastel Clouds, Sparkles & Hearts!
    float cl = vnoise((p + vec2(camShift.x * 0.2, 0.0)) * vec2(4.2, 6.0));
    col = mix(col, vec3(1.0, 0.98, 1.0), smoothstep(0.48, 0.76, cl) * step(horizon, p.y) * 0.62);
    for (float i = 0.0; i < 6.0; i += 1.0) {
      float sx = (mod(i, 2.0) < 0.5 ? -1.0 : 1.0) * (0.44 + 0.10 * i * 0.5);
      float sy = horizon + 0.10 + sin(uTime * 0.7 + i * 1.9) * 0.05 + mod(i, 3.0) * 0.08;
      vec2 dp = p - vec2(sx - camShift.x * 0.45, sy);
      // 4-point kawaii star sparkle
      float star = max(exp(-abs(dp.x) * 48.0) * exp(-abs(dp.y) * 14.0), exp(-abs(dp.y) * 48.0) * exp(-abs(dp.x) * 14.0));
      vec3 sCol = mod(i, 2.0) < 0.5 ? vec3(1.0, 0.32, 0.62) : vec3(0.42, 0.80, 1.0);
      col = mix(col, sCol, clamp(star * 0.85, 0.0, 0.85));
    }

  } else if (tid == 7.0) {
    // BEACH: Tropical Sunset Orb, Soft Ocean Clouds & Distant Palm Headland!
    vec2 sunPos = vec2(0.32 - camShift.x * 0.3, horizon + 0.22);
    float sr = length(p - sunPos);
    col += vec3(1.0, 0.84, 0.44) * (smoothstep(0.15, 0.11, sr) * 0.90 + exp(-sr * 4.2) * 0.45);
    float cl = vnoise((p + vec2(camShift.x * 0.18, 0.0)) * vec2(3.8, 7.2));
    col = mix(col, vec3(1.0, 0.94, 0.84), smoothstep(0.54, 0.80, cl) * step(horizon + 0.06, p.y) * 0.45);
    // Distant tropical headland on left horizon
    float cape = horizon + 0.075 * smoothstep(-0.18, -0.78, p.x + camShift.x * 0.3) * (0.7 + 0.3 * sin(p.x * 9.0));
    if (p.y < cape && p.y > horizon - 0.02) col = vec3(0.16, 0.46, 0.42);

  } else if (tid == 8.0) {
    // DARK: Deep Cosmic Observatory, Milky Way Rift & Armillary Astrolabe Rings!
    float mw = exp(-pow((p.y - p.x * 0.45 - 0.18) * 3.8, 2.0));
    float neb = vnoise((p + camShift * 0.2) * 5.2);
    col += mix(vec3(0.14, 0.28, 0.65), vec3(0.52, 0.24, 0.72), neb) * mw * neb * 0.42;
    vec2 suv = (p + camShift * 0.35) * 28.0;
    float rnd = hash21(floor(suv));
    if (rnd > 0.82) {
      float tw = 0.6 + 0.4 * sin(uTime * 2.5 + rnd * 40.0);
      col += mix(vec3(0.62, 0.84, 1.0), vec3(1.0, 0.92, 0.55), fract(rnd * 17.0)) * smoothstep(0.17, 0.0, length(fract(suv) - 0.5)) * tw;
    }
    vec2 ap = p - vec2(-camShift.x * 0.3, horizon + 0.14);
    float ar = length(ap);
    col += vec3(0.52, 0.80, 1.0) * (smoothstep(0.006, 0.0, abs(ar - 0.34)) * 0.48 + smoothstep(0.005, 0.0, abs(length(vec2(ap.x * 1.4, ap.y)) - 0.28)) * 0.34);

  } else if (tid == 9.0) {
    // GUNDAM: Orbital Colony Hangar Ribs, Starry Space Viewport & RX-78 Beacons!
    float archR = length(p - vec2(-camShift.x * 0.3, horizon - 0.05));
    float ribs = smoothstep(0.016, 0.0, abs(fract(archR * 5.0) - 0.5) - 0.025) * step(horizon, p.y);
    col = mix(col, vec3(0.0, 0.34, 0.68), ribs * 0.32);
    float sideBeacon = smoothstep(0.58, 0.86, abs(p.x));
    col += mix(vec3(0.0, 0.38, 0.82), vec3(0.88, 0.10, 0.16), step(0.0, p.x)) * sideBeacon * 0.24;

  } else if (tid == 10.0) {
    // HI-VIS: Industrial Hazard Chevron Gantry & Radar Sweep Beams!
    float strip = step(horizon, p.y) * step(p.y, horizon + 0.075);
    float chev = step(0.5, fract((p.x + camShift.x * 0.4) * 9.0 + (p.y - horizon) * 14.0));
    col = mix(col, vec3(0.94, 1.0, 0.0), strip * chev * (0.58 + uLow * 0.35));
    float sweepAng = sin(uTime * 0.9) * 0.65;
    vec2 sp = p - vec2(-camShift.x * 0.3, horizon);
    float dSweep = abs(sp.x * cos(sweepAng) - sp.y * sin(sweepAng));
    col += vec3(0.0, 1.0, 0.45) * exp(-dSweep * 18.0) * step(horizon, p.y) * 0.25;

  } else if (tid == 11.0) {
    // TUXEDO: Grand Art-Deco Champagne-Gold Sunburst Fan Arches & Fluted Columns!
    vec2 tp = p - vec2(-camShift.x * 0.35, horizon);
    float tr = length(tp);
    float tang = atan(max(0.0, tp.y), tp.x);
    float rays = smoothstep(0.16, 0.0, abs(fract(tang * 5.093) - 0.5)) * smoothstep(0.62, 0.06, tr) * step(horizon, p.y);
    float arch = (smoothstep(0.009, 0.0, abs(tr - 0.26)) + smoothstep(0.007, 0.0, abs(tr - 0.42)) * 0.7) * step(horizon, p.y);
    col += vec3(0.88, 0.72, 0.30) * (rays * 0.30 + arch * 0.48);

  } else if (tid == 12.0) {
    // PASTEL: Translucent Watercolor Rainbow Arc + Billowing Cotton-Candy Cloud Banks!
    vec2 rp = p - vec2(-camShift.x * 0.3, horizon - 0.05);
    float rr = length(rp);
    if (p.y > horizon && rr > 0.26 && rr < 0.44) {
      float rt = (rr - 0.26) / 0.18;
      vec3 rb = mix(mix(vec3(0.64, 0.88, 1.0), vec3(0.84, 0.72, 1.0), smoothstep(0.0, 0.5, rt)),
                    vec3(1.0, 0.76, 0.88), smoothstep(0.5, 1.0, rt));
      float rEnv = sin(rt * 3.14159);
      col = mix(col, rb, rEnv * 0.48);
    }
    float cl = vnoise((p + vec2(camShift.x * 0.22, 0.0)) * vec2(4.0, 5.5));
    col = mix(col, vec3(1.0, 0.96, 1.0), smoothstep(0.45, 0.74, cl) * step(horizon - 0.02, p.y) * 0.58);

  } else if (tid == 13.0) {
    // COLORBLIND: Okabe-Ito Architectural Blueprint Mesas & Precision Compass Arcs!
    float bx = p.x + camShift.x * 0.35;
    float stepH = horizon + 0.04 + 0.06 * floor(fract(sin(floor(bx * 6.0) * 12.9) * 43758.5) * 3.0);
    if (p.y < stepH && p.y > horizon - 0.02) col = mix(col, vec3(0.00, 0.45, 0.70), 0.26);
    float cr = length(p - vec2(-camShift.x * 0.3, horizon + 0.10));
    col = mix(col, vec3(0.84, 0.37, 0.00), smoothstep(0.007, 0.0, abs(cr - 0.32)) * 0.48);

  } else if (tid == 14.0) {
    // COMIC BOOK: Ben-Day Halftone Sky, Pop-Art Inked Metropolis & Action Speedlines!
    vec2 hd = fract((p + camShift * 0.15) * 34.0) - 0.5;
    float dots = smoothstep(0.26, 0.16, length(hd)) * smoothstep(horizon, horizon + 0.48, p.y);
    col = mix(col, vec3(0.96, 0.76, 0.16), dots * 0.32);
    vec2 mp = p - vec2(-camShift.x * 0.4, horizon + 0.14);
    float mang = atan(mp.y, mp.x);
    float spokes = smoothstep(0.06, 0.0, abs(fract(mang * 7.639 + sin(floor(mang * 12.0)) * 0.12) - 0.5));
    col = mix(col, vec3(0.88, 0.14, 0.26), spokes * smoothstep(0.24, 0.62, length(mp)) * (0.24 + uAudio * 0.22));
    // Pop-art skyline
    float cx = p.x + camShift.x * 0.38;
    float ch = horizon + 0.06 + hash21(vec2(floor(cx * 10.0), 4.0)) * 0.16;
    if (p.y < ch && p.y > horizon - 0.02) {
      float inkEdge = smoothstep(0.01, 0.0, abs(p.y - ch));
      col = mix(vec3(0.14, 0.38, 0.90), vec3(0.06, 0.06, 0.08), inkEdge);
    }

  } else if (tid == 15.0) {
    // MANGA: Crimson Full Moon, Sumi-e Ink Mountain Peaks & Action Speedlines!
    vec2 moonP = p - vec2(0.28 - camShift.x * 0.3, horizon + 0.24);
    col = mix(col, vec3(0.84, 0.09, 0.24), smoothstep(0.14, 0.132, length(moonP)) * 0.88);
    vec2 mp = p - vec2(-camShift.x * 0.4, horizon + 0.14);
    float mang = atan(mp.y, mp.x);
    float spokes = smoothstep(0.055, 0.0, abs(fract(mang * 8.2 + sin(floor(mang * 11.0)) * 0.14) - 0.5));
    col = mix(col, vec3(0.08, 0.08, 0.10), spokes * smoothstep(0.26, 0.64, length(mp)) * (0.22 + uAudio * 0.24));
    // Sumi-e ink mountain silhouette
    float mx = p.x + camShift.x * 0.32;
    float mh = horizon + 0.05 + 0.11 * abs(sin(mx * 3.8)) + 0.04 * sin(mx * 11.5);
    if (p.y < mh && p.y > horizon - 0.02) {
      col = mix(vec3(0.16, 0.16, 0.19), vec3(0.06, 0.06, 0.08), smoothstep(mh - 0.02, mh, p.y));
    }

  } else if (tid == 16.0) {
    // ARIZONA: Sakura Rising Sun, Silhouetted Cherry-Blossom Branches & Misty Pagoda Hills!
    float ar = length(p - vec2(-camShift.x * 0.32, horizon + 0.20));
    col = mix(col, vec3(0.98, 0.62, 0.76), smoothstep(0.18, 0.14, ar) * 0.68);
    col += vec3(0.92, 0.76, 0.28) * exp(-ar * 4.8) * 0.28;
    // Misty turquoise pagoda hills
    float th = horizon + 0.05 + 0.055 * sin((p.x + camShift.x * 0.25) * 4.2);
    if (p.y < th && p.y > horizon - 0.02) col = mix(col, vec3(0.12, 0.54, 0.52), 0.55);
    // Flanking cherry-blossom clusters near upper left/right corners
    for (float s = -1.0; s <= 1.0; s += 2.0) {
      vec2 bp = p - vec2(s * 0.66 - camShift.x * 0.4, horizon + 0.28);
      float bl = length(bp);
      col = mix(col, vec3(1.0, 0.64, 0.80), smoothstep(0.22, 0.06, bl) * (0.45 + 0.35 * vnoise(bp * 24.0)));
    }

  } else {
    // RANDOM: Dynamic Palette-Driven Bauhaus Geometric Horizon Monument!
    vec2 rp = p - vec2(-camShift.x * 0.35, horizon + 0.14);
    float ring = smoothstep(0.01, 0.0, abs(length(rp) - 0.26));
    col = mix(col, uRimCol, ring * 0.65);
  }

  // ========================================================================
  // 18 BESPOKE 3D RAY-PROJECTED PERSPECTIVE FLOORS / LANDSCAPES
  // ========================================================================
  if (p.y < localHorizon) {
    float dy = max(0.012, localHorizon - p.y);
    float z = 0.85 / dy;
    float x = (p.x + camShift.x * 1.15) * z;
    float zScroll = z - uTime * (0.25 + uAudio * 0.9);
    float fog = exp(-z * 0.095);

    vec3 fl = uFloorCol;

    if (tid == 0.0) {
      // PISTACHIO: Sunlit mossy forest floor + winding wood-bark trail + dappled canopy sunlight!
      float pathCurve = sin(z * 0.35) * 1.1;
      float onPath = smoothstep(1.35, 0.45, abs(x - pathCurve));
      float moss = vnoise(vec2(x * 1.4, z * 1.4));
      vec3 forestGround = mix(vec3(0.14, 0.38, 0.18), vec3(0.24, 0.54, 0.25), moss);
      vec3 trailCol = mix(vec3(0.56, 0.42, 0.26), vec3(0.72, 0.56, 0.36), vnoise(vec2(x * 3.2, z * 1.8)));
      fl = mix(forestGround, trailCol, onPath * 0.85);
      // Dappled golden canopy light pools across the forest floor
      float dapple = smoothstep(0.52, 0.82, vnoise(vec2(x * 0.85 + sin(uTime * 0.25) * 0.2, z * 0.85)));
      fl += vec3(0.95, 0.92, 0.54) * dapple * 0.24;

    } else if (tid == 5.0) {
      // ICE CREAM: Rolling 3D golden waffle-cone hills & valleys with 45-degree diamond waffle ribs!
      float hillWave = sin(x * 0.65 + 0.5) * cos(z * 0.55) + 0.45 * sin(x * 1.25 - z * 0.9);
      float zDisplaced = z + hillWave * 0.28;
      // 45-degree diamond waffle grid mapped onto the rolling hills
      vec2 wRot = vec2(x + zDisplaced, x - zDisplaced) * 1.15;
      vec2 wg = abs(fract(wRot) - 0.5);
      float rib = smoothstep(0.12, 0.03, min(wg.x, wg.y));
      float slopeShade = clamp(hillWave * 0.38 + 0.58, 0.25, 1.0);
      vec3 bakedGold = mix(vec3(0.78, 0.54, 0.28), vec3(0.97, 0.81, 0.54), slopeShade);
      fl = mix(bakedGold, vec3(0.58, 0.34, 0.14), rib * 0.65);
      // Melted pastel cream ribbons gently pooling in the lowest waffle valleys!
      float valleyPool = smoothstep(-0.55, -0.95, hillWave);
      fl = mix(fl, vec3(1.0, 0.72, 0.84), valleyPool * 0.36);

    } else if (tid == 6.0) {
      // HELLO KITTY: Sweeping 3D Puffy Diamond-Tufted Pink Plush Quilt with Pearl Tuft Buttons!
      vec2 qRot = vec2(x + z, x - z) * 0.72;
      vec2 qf = fract(qRot);
      // Real 3D pillow dome puff height inside each diamond quilt square!
      float puff = pow(max(0.0, sin(qf.x * 3.14159) * sin(qf.y * 3.14159)), 0.65);
      // Directional light gradient across each puffy cushion
      float nx = cos(qf.x * 3.14159) * sin(qf.y * 3.14159);
      float ny = sin(qf.x * 3.14159) * cos(qf.y * 3.14159);
      float domeLit = clamp(0.65 + (nx * -0.45 + ny * 0.55) * 0.42 + puff * 0.24, 0.0, 1.15);
      float chk = mod(floor(qRot.x) + floor(qRot.y), 2.0);
      vec3 plushCol = mix(vec3(1.0, 0.78, 0.88), vec3(1.0, 0.90, 0.95), chk);
      fl = plushCol * domeLit;
      // Stitched diagonal quilt seams
      vec2 seam = abs(qf - 0.5);
      float seamLine = smoothstep(0.45, 0.495, max(seam.x, seam.y));
      fl = mix(fl, vec3(0.92, 0.34, 0.60), seamLine * 0.62);
      // Glossy pearl tuft button at every diamond corner intersection
      vec2 corner = min(qf, 1.0 - qf);
      float btn = smoothstep(0.11, 0.05, length(corner));
      fl = mix(fl, vec3(1.0, 0.98, 1.0), btn * 0.85);

    } else if (tid == 7.0) {
      // BEACH: Golden Wind-Rippled 3D Sand + Curving Lacy White Sea-Foam + Animated Turquoise Ocean!
      float shoreLine = -0.35 + sin(z * 0.45 + 0.6) * 1.05 + sin(uTime * 1.15 + z * 0.25) * 0.28;
      float sandToSea = smoothstep(shoreLine - 0.42, shoreLine + 0.42, x);
      // Golden sunlit rippled sand (left side)
      float ripple = sin(x * 4.5 + z * 2.2) * 0.5 + 0.5;
      float grain = vnoise(vec2(x * 6.0, z * 6.0));
      vec3 drySand = mix(vec3(0.91, 0.78, 0.54), vec3(0.98, 0.88, 0.66), ripple * 0.65 + grain * 0.35);
      float wetZone = smoothstep(shoreLine - 1.3, shoreLine, x) * (1.0 - sandToSea);
      vec3 sandCol = mix(drySand, vec3(0.74, 0.58, 0.36), wetZone * 0.65);
      // Animated sunlit turquoise ocean waves (right side)
      float w1 = sin(x * 1.8 + uTime * 1.7) * cos(z * 1.4 - uTime * 1.2);
      float w2 = sin(x * 3.1 - z * 2.2 + uTime * 2.1) * 0.5;
      float wave = (w1 + w2) * (0.5 + uLow * 0.55);
      vec3 seaCol = mix(vec3(0.03, 0.46, 0.66), vec3(0.14, 0.82, 0.90), clamp(wave * 0.5 + 0.5, 0.0, 1.0));
      float glitter = pow(max(0.0, wave), 4.0) * exp(-abs(p.x - 0.32) * 3.6);
      seaCol += vec3(1.0, 0.92, 0.64) * glitter * 1.35;
      fl = mix(sandCol, seaCol, sandToSea);
      // Lacy white surging sea-foam band right along the shoreline!
      float foamBand = exp(-pow((x - shoreLine) * 3.6, 2.0));
      float lace = smoothstep(0.32, 0.75, vnoise(vec2(x * 4.5, z * 4.5 - uTime * 0.8)));
      fl = mix(fl, vec3(0.98, 0.99, 1.0), foamBand * (0.55 + 0.45 * lace));

    } else if (tid == 2.0) {
      // ROBOT (EVA-01): Rich Royal-Purple Armored Hex-Panel GeoFront Launch Deck!
      vec2 g = abs(fract(vec2(x, z) * 0.95) - 0.5);
      float line = smoothstep(0.045 + 0.004 * z, 0.0, min(g.x, g.y));
      fl = mix(vec3(0.22, 0.07, 0.44), vec3(0.32, 0.11, 0.58), step(0.5, fract(z * 0.45)));
      fl = mix(fl, uGridCol, line * (0.85 + uLow * 0.5));
      // Twin neon acid-green catapult guide rails down the center
      float rail = smoothstep(0.12, 0.02, abs(abs(x) - 1.35));
      fl += vec3(0.55, 1.0, 0.18) * rail * (0.65 + uAudio * 0.45);

    } else if (tid == 11.0) {
      // TUXEDO: Polished Black & Ivory Art-Deco Checkerboard Marble Ballroom Floor!
      float chk = mod(floor(x * 0.75) + floor(z * 0.75), 2.0);
      fl = mix(vec3(0.07, 0.07, 0.10), vec3(0.36, 0.34, 0.33), chk);
      vec2 g = abs(fract(vec2(x, z) * 0.75) - 0.5);
      fl = mix(fl, uGridCol, smoothstep(0.04, 0.0, min(g.x, g.y)) * 0.75);

    } else if (tid == 12.0) {
      // PASTEL: Dreamy Iridescent Pearl-Mist Cloud Sea with Soft Pastel Ripples!
      float m1 = vnoise(vec2(x * 0.65, z * 0.65 - uTime * 0.18));
      float m2 = sin(x * 1.4 + z * 1.1 + uTime * 0.6) * 0.5 + 0.5;
      fl = mix(vec3(0.92, 0.86, 1.0), vec3(1.0, 0.88, 0.96), m1);
      fl = mix(fl, vec3(0.82, 0.94, 1.0), m2 * 0.35);

    } else if (tid == 16.0) {
      // ARIZONA: Shimmering Chilled Turquoise Pond Floor with Golden Concentric Ripples!
      float rip = sin(length(vec2(x * 0.8, z - 4.0)) * 3.8 - uTime * 1.6) * 0.5 + 0.5;
      fl = mix(vec3(0.56, 0.84, 0.80), vec3(0.78, 0.95, 0.92), rip * 0.6);
      float goldRing = smoothstep(0.90, 0.98, rip);
      fl = mix(fl, vec3(0.94, 0.78, 0.30), goldRing * 0.45);

    } else {
      // Perspective grid / catapult / avenue / comic-ink / blueprint floor
      float scale = tid == 1.0 ? 1.15 : 0.95;
      vec2 g = abs(fract(vec2(x, tid == 1.0 ? zScroll : z) * scale) - 0.5);
      float lw = 0.035 + 0.004 * z;
      float line = smoothstep(lw, 0.0, min(g.x, g.y));
      float glow = tid == 1.0 || tid == 10.0 ? (0.85 + uLow * 0.55) : 0.48;
      fl = mix(fl, uGridCol, line * glow);
    }

    float floorSpot = exp(-length(vec2(x * 0.14 - (uLight.x - 0.5) * 1.4, (z - 4.0) * 0.18)) * 1.4);
    fl += mix(uFillCol, uRimCol, 0.5) * floorSpot * (0.24 + uAudio * 0.32);

    col = mix(uSkyBot, fl, fog);
  }

  fragColor = vec4(col, clamp(0.32 + uDepth * 0.68, 0.0, 1.0));
}`;

function compileProgram(gl, vsSrc, fsSrc) {
  const compile = (type, src) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const err = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error(err || 'Shader compile error');
    }
    return sh;
  };
  const vs = compile(gl.VERTEX_SHADER, vsSrc);
  const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const err = gl.getProgramInfoLog(prog);
    gl.deleteProgram(prog);
    throw new Error(err || 'Program link error');
  }
  return prog;
}

/* ============================================================================
 * Runtime State
 * ========================================================================== */
let depthPct = 0;
let tiltLocked = false;
let activeTheme = 'default';
let webglFailed = false;
let listenersBound = false;
let contextListenersBound = false;
let controlsApi = null;

let worldCanvas = null;
let wgl = null;
let worldProg = null;
let worldVao = null;
let wLoc = {};

let rafId = null;
let lastFrameMs = 0;
let phaseSec = 0;
let smoothNx = 0.5;
let smoothNy = 0.34;
let targetNx = 0.5;
let targetNy = 0.34;
let gyroActive = false;
let dirtyFrames = 0;
let cachedRandPal = null;
let lastTiltRx = '';
let lastTiltRy = '';
let lastLightAng = '';
let beatSyncQueued = false;

const hitTimers = new WeakMap();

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

function getThemeSkin(themeName = activeTheme) {
  return themeName === 'random' ? (document.body.dataset.randomFx || 'random') : (themeName || 'default');
}

function getProfile(themeName = activeTheme) {
  return THEME_PROFILES[getThemeSkin(themeName)] || THEME_PROFILES.default;
}

function cssColorToRgb01(cssStr, fallback = [0.2, 0.7, 0.4]) {
  const s = String(cssStr || '').trim();
  const hex3 = s.match(/^#([0-9a-f]{3})$/i);
  const full = hex3 ? '#' + hex3[1].split('').map((c) => c + c).join('') : s;
  const hex6 = full.match(/^#([0-9a-f]{6})$/i);
  if (hex6) {
    const n = parseInt(hex6[1], 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  const rgb = full.match(/^rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
  if (rgb) return [+rgb[1] / 255, +rgb[2] / 255, +rgb[3] / 255];
  return fallback;
}

function readThemePaletteRgb() {
  const cs = getComputedStyle(document.documentElement);
  const pick = (k, fb) => cssColorToRgb01(cs.getPropertyValue(k), fb);
  return {
    bg: pick('--Background', [0.1, 0.1, 0.14]),
    main: pick('--Main', [0.0, 0.71, 0.19]),
    accent: pick('--Accent', [1.0, 0.6, 0.0]),
  };
}

function bindContextRecovery() {
  if (contextListenersBound || !worldCanvas) return;
  contextListenersBound = true;
  worldCanvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    stopLoop();
    wgl = null;
    worldProg = null;
    worldVao = null;
  });
  worldCanvas.addEventListener('webglcontextrestored', () => {
    webglFailed = false;
    if (depthPct > 0 && !isSuppressed() && initWorldGL()) {
      applyDepthCSS();
      wake(20);
    }
  });
}

function initWorldGL() {
  if (wgl && worldProg) return true;
  if (webglFailed) return false;
  try {
    // Clean up any legacy beat overlay canvas if ever present
    document.getElementById('theme-3d-beat-canvas')?.remove();

    worldCanvas = document.getElementById('theme-3d-stage-canvas');
    if (!worldCanvas) {
      worldCanvas = document.createElement('canvas');
      worldCanvas.id = 'theme-3d-stage-canvas';
      worldCanvas.setAttribute('aria-hidden', 'true');
      const osc = document.getElementById('background-oscilloscope');
      if (osc && osc.parentNode) osc.before(worldCanvas);
      else document.body.prepend(worldCanvas);
    }
    wgl = worldCanvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!wgl) throw new Error('WebGL2 unavailable');
    worldProg = compileProgram(wgl, WORLD_VS, WORLD_FS);
    worldVao = wgl.createVertexArray();
    for (const u of ['uRes','uTime','uDepth','uTheme','uAudio','uLow','uLight','uSkyTop','uSkyBot','uFloorCol','uGridCol','uRimCol','uFillCol']) {
      wLoc[u] = wgl.getUniformLocation(worldProg, u);
    }
    bindContextRecovery();
    resizeWorldCanvas();
    return true;
  } catch (err) {
    console.warn('Theme3DStage: WebGL2 world unavailable, using native CSS 3D depth.', err);
    webglFailed = true;
    return false;
  }
}

function resizeWorldCanvas() {
  if (!worldCanvas || !wgl) return;
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  const isMobile = w <= 767;
  const dpr = Math.min(isMobile ? 1.0 : 1.25, Math.max(1, window.devicePixelRatio || 1));
  worldCanvas.width = Math.round(w * dpr);
  worldCanvas.height = Math.round(h * dpr);
  wgl.viewport(0, 0, worldCanvas.width, worldCanvas.height);
}

/**
 * Mounts lightweight 5-face native preserve-3d extrusion walls directly inside every
 * .beat-square child of .bar-visual (ZERO scroll lag, ZERO tilt drift, ZERO overlay bugs!).
 */
function buildBeatWallRig() {
  const rig = document.createElement('span');
  rig.className = 'd3-beat-walls';
  rig.setAttribute('aria-hidden', 'true');
  rig.innerHTML =
    '<i class="d3-w d3-w-b"></i>'
    + '<i class="d3-w d3-w-t"></i>'
    + '<i class="d3-w d3-w-l"></i>'
    + '<i class="d3-w d3-w-r"></i>'
    + '<i class="d3-w-glint"></i>'
    + '<i class="d3-w-flair"></i>';
  return rig;
}

export function sync3DBeatBlocks() {
  const root = document.getElementById('all-tracks-wrapper');
  if (!root) return;
  const active = depthPct > 0 && !isSuppressed();
  if (!active) {
    root.querySelectorAll('.d3-beat-walls').forEach((el) => el.remove());
    return;
  }
  const squares = root.querySelectorAll('.bar-visual .beat-square[data-beat-index]');
  for (let i = 0; i < squares.length; i++) {
    const sq = squares[i];
    if (!sq.querySelector(':scope > .d3-beat-walls')) {
      sq.appendChild(buildBeatWallRig());
    }
  }
}

function scheduleBeatSync() {
  if (beatSyncQueued) return;
  beatSyncQueued = true;
  requestAnimationFrame(() => {
    beatSyncQueued = false;
    sync3DBeatBlocks();
  });
}

function trigger3DBeatPulse(trackIndex, barIndex, beatIndex) {
  if (depthPct <= 0 || isSuppressed()) return;
  const sq = document.querySelector(
    `.bar-visual[data-container-index="${trackIndex}"][data-bar-index="${barIndex}"] .beat-square[data-beat-index="${beatIndex}"]`
  );
  if (!sq || sq.classList.contains('rested')) return;
  const prevTimer = hitTimers.get(sq);
  if (prevTimer) clearTimeout(prevTimer);

  sq.classList.remove('d3-beat-hit');
  // Trigger clean CSS keyframe restart on the flair burst without forcing whole-page reflow
  const flair = sq.querySelector(':scope > .d3-beat-walls > .d3-w-flair');
  if (flair) {
    flair.classList.remove('is-burst');
    void flair.offsetWidth;
    flair.classList.add('is-burst');
  }
  sq.classList.add('d3-beat-hit');
  const timer = setTimeout(() => {
    sq.classList.remove('d3-beat-hit');
    flair?.classList.remove('is-burst');
    hitTimers.delete(sq);
  }, 240);
  hitTimers.set(sq, timer);
  wake(18);
}

function clear3DPlayheads() {
  document.querySelectorAll('.beat-square.d3-beat-hit').forEach((sq) => {
    sq.classList.remove('d3-beat-hit');
    sq.querySelector(':scope > .d3-beat-walls > .d3-w-flair')?.classList.remove('is-burst');
  });
}

function applyDepthCSS() {
  const norm = isSuppressed() ? 0 : depthPct / 100;
  const root = document.documentElement;
  const prof = getProfile(activeTheme);
  root.style.setProperty('--theme-3d-depth', norm.toFixed(3));
  root.style.setProperty('--theme-3d-tilt-lock', tiltLocked ? '0' : '1');
  document.body?.classList.toggle('theme-3d-active', norm > 0);
  document.body?.classList.remove('theme-3d-beats-gl', 'theme-3d-overlay-open');
  document.body?.classList.toggle('theme-3d-tilt-locked', tiltLocked);
  document.body.dataset.theme3dDepth = String(Math.round(norm * 100));
  document.body.dataset.theme3dFlair = prof.flair;

  if (norm <= 0) {
    lastTiltRx = '';
    lastTiltRy = '';
    lastLightAng = '';
    root.style.setProperty('--d3-card-rx', '0deg');
    root.style.setProperty('--d3-card-ry', '0deg');
    root.style.setProperty('--d3-light-ang', '145deg');
  }

  const showWorld = norm > 0 && !webglFailed;
  if (worldCanvas) {
    worldCanvas.style.display = showWorld ? 'block' : 'none';
    worldCanvas.style.opacity = showWorld ? String(Math.min(1, 0.35 + norm * 0.65)) : '0';
  }
}

/** Update ONLY GPU-composited deck tilt & directional light angle CSS variables */
function updateCompositorTilt(norm) {
  const cardRx = tiltLocked
    ? `${(5.5 * norm).toFixed(2)}deg`
    : `${((5.5 * norm) + (0.5 - smoothNy) * 10.0 * norm).toFixed(2)}deg`;
  const cardRy = tiltLocked
    ? '0deg'
    : `${((smoothNx - 0.5) * 12.0 * norm).toFixed(2)}deg`;
  const lightAng = `${Math.round(135 + (smoothNx - 0.5) * 70 + (smoothNy - 0.5) * 35)}deg`;

  if (cardRx === lastTiltRx && cardRy === lastTiltRy && lightAng === lastLightAng) return;
  lastTiltRx = cardRx;
  lastTiltRy = cardRy;
  lastLightAng = lightAng;

  const root = document.documentElement;
  root.style.setProperty('--d3-card-rx', cardRx);
  root.style.setProperty('--d3-card-ry', cardRy);
  root.style.setProperty('--d3-light-ang', lightAng);
}

function wake(frames = 20) {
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

  // Strictly real audio energy (0 when silent — zero fake equalizer motion!)
  const audio = visualBus.audio;
  const realEnergy = audio.isPlaying ? Math.min(1, audio.energy * 1.55 + audio.beatPulse * 0.45) : 0;
  const realLow = audio.isPlaying ? Math.min(1, audio.low * 1.7) : 0;

  const ptr = visualBus.pointer;
  if (!gyroActive) {
    if (ptr.inside && ptr.active > 0.02) {
      targetNx = ptr.nx;
      targetNy = ptr.ny;
    } else {
      targetNx = 0.5;
      targetNy = 0.34;
    }
  }
  smoothNx += (targetNx - smoothNx) * Math.min(1, dt * 7);
  smoothNy += (targetNy - smoothNy) * Math.min(1, dt * 7);
  updateCompositorTilt(norm);

  phaseSec += dt * (audio.isPlaying ? (1 + realEnergy * 1.4) : 0.28);
  const prof = getProfile(activeTheme);
  const isRand = activeTheme === 'random';
  const randPal = isRand ? (cachedRandPal || (cachedRandPal = readThemePaletteRgb())) : null;

  // === SINGLE DRAW CALL: Full-Screen Procedural 3D World Backdrop ===
  if (wgl && worldProg) {
    wgl.useProgram(worldProg);
    wgl.bindVertexArray(worldVao);
    wgl.uniform2f(wLoc.uRes, worldCanvas.width, worldCanvas.height);
    wgl.uniform1f(wLoc.uTime, phaseSec);
    wgl.uniform1f(wLoc.uDepth, norm);
    wgl.uniform1f(wLoc.uTheme, prof.id);
    wgl.uniform1f(wLoc.uAudio, realEnergy);
    wgl.uniform1f(wLoc.uLow, realLow);
    wgl.uniform2f(wLoc.uLight, smoothNx, smoothNy);
    wgl.uniform3fv(wLoc.uSkyTop, prof.skyTop);
    wgl.uniform3fv(wLoc.uSkyBot, prof.skyBot);
    wgl.uniform3fv(wLoc.uFloorCol, isRand ? randPal.bg : prof.floor);
    wgl.uniform3fv(wLoc.uGridCol, isRand ? randPal.main : prof.grid);
    wgl.uniform3fv(wLoc.uRimCol, isRand ? randPal.accent : prof.rim);
    wgl.uniform3fv(wLoc.uFillCol, isRand ? randPal.main : prof.fill);
    wgl.drawArrays(wgl.TRIANGLE_STRIP, 0, 4);
  }

  const settling = Math.abs(targetNx - smoothNx) > 0.003 || Math.abs(targetNy - smoothNy) > 0.003;
  if (dirtyFrames > 0) dirtyFrames--;
  const isAnimatedTheme = prof.id === 1 || prof.id === 2 || prof.id === 7 || prof.id === 8;
  if (audio.isPlaying || settling || dirtyFrames > 0 || (isAnimatedTheme && norm > 0 && ptr.active > 0.01)) {
    rafId = requestAnimationFrame(renderLoop);
  }
}

function bindGlobalListeners() {
  if (listenersBound) return;
  listenersBound = true;

  window.addEventListener('resize', () => {
    resizeWorldCanvas();
    if (depthPct > 0) wake(10);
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
    else if (depthPct > 0 && !isSuppressed()) wake(10);
  });

  document.addEventListener('themeapplied', (e) => {
    activeTheme = e.detail?.themeName || AppState.getCurrentTheme?.() || 'default';
    cachedRandPal = readThemePaletteRgb();
    applyDepthCSS();
    if (depthPct > 0 && !isSuppressed()) {
      scheduleBeatSync();
      wake(16);
    }
  });

  document.addEventListener('metronometrackbeat', (e) => {
    const d = e.detail || {};
    if (d.stopped) { clear3DPlayheads(); return; }
    trigger3DBeatPulse(d.trackIndex, d.bar, d.beat);
  });

  for (const ev of ['trackselectionchanged', 'barstructurechanged', 'historyapplied', 'appstatechange', 'editmodechanged']) {
    document.addEventListener(ev, () => {
      if (depthPct > 0 && !isSuppressed()) scheduleBeatSync();
    });
  }
  AppState.subscribeMusicalMutations?.(() => {
    if (depthPct > 0 && !isSuppressed()) scheduleBeatSync();
  });

  const tracksRoot = document.getElementById('all-tracks-wrapper');
  if (tracksRoot && typeof MutationObserver !== 'undefined') {
    const mo = new MutationObserver((mutations) => {
      if (depthPct <= 0 || isSuppressed()) return;
      for (const m of mutations) {
        for (const n of m.addedNodes) {
          if (n.nodeType === 1 && !n.classList?.contains('d3-beat-walls')) {
            scheduleBeatSync();
            return;
          }
        }
      }
    });
    mo.observe(tracksRoot, { childList: true, subtree: true });
  }

  visualBus.subscribePointer(() => {
    gyroActive = false;
    if (depthPct > 0 && !isSuppressed()) wake(16);
  });
  visualBus.subscribeBeat(() => {
    if (depthPct > 0 && !isSuppressed()) wake(18);
  });
}

export function set3DDepth(nextPct, { persist = true } = {}) {
  depthPct = persist ? save3DDepthPref(nextPct) : Math.max(0, Math.min(100, Math.round(Number(nextPct) || 0)));
  activeTheme = AppState.getCurrentTheme?.() || document.body?.dataset?.plate || 'default';
  bindGlobalListeners();
  applyDepthCSS();
  controlsApi?.sync(depthPct);

  if (depthPct <= 0 || isSuppressed()) {
    stopLoop();
    clear3DPlayheads();
    sync3DBeatBlocks();
    return depthPct;
  }

  updateCompositorTilt(depthPct / 100);
  initWorldGL();
  applyDepthCSS();
  sync3DBeatBlocks();
  wake(20);
  return depthPct;
}

export function set3DTiltLocked(locked) {
  tiltLocked = Boolean(locked);
  saveTiltLockPref(tiltLocked);
  applyDepthCSS();
  controlsApi?.sync(depthPct);
  if (depthPct > 0) {
    updateCompositorTilt(depthPct / 100);
    wake(12);
  }
}

export function get3DDepth() {
  return depthPct;
}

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
    btn.addEventListener('click', () => { set3DDepth(preset.val); });
    presetRow.appendChild(btn);
    presetBtns.push(btn);
  }

  slider.addEventListener('input', () => {
    set3DDepth(Number(slider.value));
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
    set3DDepth(initial, { persist: false });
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
    getStats: () => {
      const root = document.getElementById('all-tracks-wrapper');
      const tracks = root ? root.querySelectorAll('.track').length : 0;
      const bars = root ? root.querySelectorAll('.bar-visual').length : 0;
      const beats = root ? root.querySelectorAll('.bar-visual .beat-square[data-beat-index] > .d3-beat-walls').length : 0;
      return {
        engine: 'webgl2-world+native-3d-beats',
        tracks,
        bars,
        beats,
        flair: getProfile(activeTheme).flair,
        zeroLagNative: true,
      };
    },
  };
}
