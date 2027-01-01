/**
 * theme3DStage.js
 * Zero-Lag Full-WebGL2 3D World + Per-Bar Child-Canvas Instanced 3D Beat Engine (v271):
 *  - Layer 1 (1 draw call, raw WebGL2): Full-screen procedural 3D World Backdrop
 *    (#theme-3d-stage-canvas at z-index: 1) with 18 bespoke theme worlds (Pistachio forest,
 *    Ice Cream rolling waffle hills, Hello Kitty 3D puffy quilt, Beach sand+water, vivid
 *    royal-purple Robot GeoFront, Synthwave Outrun mountains, Spider Manhattan skyline, etc.).
 *  - Layer 2 (Full WebGL2 3D Shaded Beats — ZERO Scroll/Tilt Lag!):
 *    ONE single shared off-screen WebGL2 context renders real 3D Blinn-Phong + Fresnel shaded
 *    instanced beat sculptures (box monoliths, hex pistons, candy cushions, 3-layer ice-cream
 *    sandwiches, neon rims, cel-inked blocks, sliced multi-blades, 3D playhead laser scanners,
 *    and additive theme flair bursts) directly into each .bar-visual's OWN child
 *    <canvas class="d3-bar-gl-canvas"> using pure local offsetLeft/offsetTop coordinates!
 *    Because each canvas lives INSIDE .bar-visual (NOT position: fixed), the browser GPU
 *    compositor moves the WebGL2 3D beats as one rigid body with .bar-visual at 120Hz:
 *      • 0ms scroll lag (even 0% CPU when scrolling while paused!)
 *      • 0px 3D tilt drift (inherits .track's exact perspective matrix!)
 *      • Automatic clipping/z-ordering under sticky bars, Theme Menu, and modals (zero voids!)
 *      • Only 1 shared offscreen WebGL2 beat context regardless of track/bar count!
 */

import AppState from './appState.js';
import visualBus from './visualBus.js';
import { getVisualBeatSlots } from './beatTiming.js';

const STORAGE_KEY = 'metronominal3DDepth';
const LOCK_STORAGE_KEY = 'metronominal3DLockTilt';
const MAX_INSTANCES = 256;
const MAX_FLAIRS = 32;
const PAD_X = 12;
const PAD_Y = 26;

const PRESETS = [
  { val: 0, label: 'Off' },
  { val: 35, label: 'Subtle' },
  { val: 70, label: 'Studio' },
  { val: 100, label: 'Full 3D' },
];

// Theme IDs mapped directly to GPU shader uniforms + 3D beat shape/lighting/flair profiles
const THEME_PROFILES = {
  default:      { id: 0,  shape: 0, style: 0, flair: 0, key: [1.00, 0.95, 0.80], fill: [0.13, 0.77, 0.37], rim: [0.96, 0.62, 0.04], skyTop: [0.76, 0.95, 0.82], skyBot: [0.92, 0.99, 0.93], floor: [0.46, 0.34, 0.21], grid: [0.10, 0.62, 0.26], spec: 0.48, rough: 28 },
  synthwave:    { id: 1,  shape: 0, style: 1, flair: 1, key: [1.00, 0.38, 0.90], fill: [0.00, 0.96, 1.00], rim: [1.00, 0.16, 0.83], skyTop: [0.04, 0.01, 0.12], skyBot: [0.18, 0.03, 0.32], floor: [0.05, 0.01, 0.14], grid: [0.00, 0.96, 1.00], spec: 0.95, rough: 64 },
  evangelion01: { id: 2,  shape: 1, style: 1, flair: 2, key: [1.00, 0.64, 0.20], fill: [0.55, 1.00, 0.18], rim: [1.00, 0.48, 0.04], skyTop: [0.20, 0.06, 0.42], skyBot: [0.38, 0.13, 0.64], floor: [0.24, 0.08, 0.48], grid: [1.00, 0.54, 0.12], spec: 0.88, rough: 48 },
  spiderMan:    { id: 3,  shape: 0, style: 4, flair: 3, key: [1.00, 0.88, 0.64], fill: [0.16, 0.48, 1.00], rim: [0.92, 0.12, 0.18], skyTop: [0.03, 0.08, 0.20], skyBot: [0.09, 0.20, 0.42], floor: [0.04, 0.10, 0.22], grid: [0.40, 0.72, 1.00], spec: 1.00, rough: 80 },
  nierAutomata: { id: 4,  shape: 0, style: 0, flair: 0, key: [1.00, 0.97, 0.90], fill: [0.78, 0.72, 0.54], rim: [0.85, 0.70, 0.32], skyTop: [0.79, 0.76, 0.68], skyBot: [0.88, 0.86, 0.78], floor: [0.72, 0.69, 0.60], grid: [0.34, 0.32, 0.27], spec: 0.44, rough: 26 },
  iceCream:     { id: 5,  shape: 0, style: 2, flair: 4, key: [1.00, 0.94, 0.84], fill: [1.00, 0.58, 0.78], rim: [0.48, 0.92, 0.82], skyTop: [0.98, 0.89, 0.80], skyBot: [0.96, 0.85, 0.74], floor: [0.88, 0.72, 0.50], grid: [0.68, 0.44, 0.20], spec: 0.42, rough: 22 },
  helloKitty:   { id: 6,  shape: 2, style: 4, flair: 4, key: [1.00, 0.96, 0.98], fill: [1.00, 0.42, 0.66], rim: [0.45, 0.78, 1.00], skyTop: [1.00, 0.86, 0.93], skyBot: [1.00, 0.93, 0.97], floor: [1.00, 0.82, 0.90], grid: [1.00, 0.42, 0.66], spec: 0.86, rough: 56 },
  beach:        { id: 7,  shape: 0, style: 0, flair: 0, key: [1.00, 0.84, 0.50], fill: [0.06, 0.76, 0.86], rim: [1.00, 0.52, 0.32], skyTop: [0.56, 0.85, 0.98], skyBot: [0.99, 0.88, 0.66], floor: [0.05, 0.58, 0.74], grid: [0.45, 0.92, 0.98], spec: 0.92, rough: 68 },
  dark:         { id: 8,  shape: 0, style: 1, flair: 4, key: [0.86, 0.94, 1.00], fill: [0.36, 0.66, 1.00], rim: [0.99, 0.88, 0.28], skyTop: [0.02, 0.04, 0.09], skyBot: [0.05, 0.09, 0.20], floor: [0.03, 0.05, 0.11], grid: [0.48, 0.76, 1.00], spec: 0.88, rough: 64 },
  gundam:       { id: 9,  shape: 0, style: 1, flair: 1, key: [1.00, 1.00, 1.00], fill: [0.00, 0.40, 0.82], rim: [0.92, 0.10, 0.15], skyTop: [0.82, 0.86, 0.91], skyBot: [0.92, 0.94, 0.97], floor: [0.76, 0.80, 0.85], grid: [0.00, 0.36, 0.72], spec: 0.88, rough: 54 },
  hiVis:        { id: 10, shape: 0, style: 1, flair: 2, key: [0.98, 1.00, 0.42], fill: [0.00, 1.00, 0.40], rim: [0.00, 1.00, 1.00], skyTop: [0.04, 0.05, 0.04], skyBot: [0.09, 0.11, 0.06], floor: [0.05, 0.06, 0.05], grid: [0.94, 1.00, 0.00], spec: 0.88, rough: 52 },
  tuxedo:       { id: 11, shape: 0, style: 4, flair: 4, key: [1.00, 0.91, 0.68], fill: [0.83, 0.69, 0.22], rim: [0.78, 0.12, 0.15], skyTop: [0.88, 0.86, 0.82], skyBot: [0.95, 0.94, 0.90], floor: [0.14, 0.14, 0.17], grid: [0.83, 0.69, 0.22], spec: 0.95, rough: 76 },
  pastel:       { id: 12, shape: 2, style: 4, flair: 4, key: [1.00, 0.96, 1.00], fill: [0.76, 0.54, 0.98], rim: [0.24, 0.75, 0.98], skyTop: [0.94, 0.90, 1.00], skyBot: [0.99, 0.94, 0.98], floor: [0.92, 0.88, 0.98], grid: [0.72, 0.52, 0.94], spec: 0.58, rough: 34 },
  colorblind:   { id: 13, shape: 1, style: 0, flair: 0, key: [1.00, 1.00, 1.00], fill: [0.00, 0.45, 0.70], rim: [0.84, 0.37, 0.00], skyTop: [0.92, 0.95, 0.98], skyBot: [0.97, 0.98, 0.99], floor: [0.86, 0.90, 0.94], grid: [0.00, 0.45, 0.70], spec: 0.48, rough: 28 },
  comicBook:    { id: 14, shape: 0, style: 3, flair: 1, key: [1.00, 1.00, 0.94], fill: [0.88, 0.12, 0.28], rim: [0.14, 0.38, 0.92], skyTop: [1.00, 0.95, 0.80], skyBot: [1.00, 0.98, 0.90], floor: [0.98, 0.91, 0.68], grid: [0.08, 0.08, 0.10], spec: 0.22, rough: 14 },
  manga:        { id: 15, shape: 0, style: 3, flair: 1, key: [1.00, 1.00, 1.00], fill: [0.35, 0.35, 0.40], rim: [0.86, 0.08, 0.24], skyTop: [0.92, 0.92, 0.93], skyBot: [0.98, 0.98, 0.98], floor: [0.88, 0.88, 0.90], grid: [0.08, 0.08, 0.10], spec: 0.26, rough: 16 },
  arizonaTea:   { id: 16, shape: 2, style: 4, flair: 4, key: [1.00, 0.95, 0.86], fill: [0.08, 0.72, 0.65], rim: [0.95, 0.45, 0.72], skyTop: [0.78, 0.94, 0.92], skyBot: [0.92, 0.98, 0.96], floor: [0.66, 0.88, 0.85], grid: [0.08, 0.56, 0.52], spec: 0.80, rough: 52 },
  random:       { id: 17, shape: 0, style: 1, flair: 0, key: [1.00, 1.00, 1.00], fill: [0.22, 0.74, 0.97], rim: [0.96, 0.25, 0.37], skyTop: [0.10, 0.10, 0.16], skyBot: [0.18, 0.16, 0.26], floor: [0.12, 0.12, 0.18], grid: [0.40, 0.80, 0.96], spec: 0.78, rough: 44 },
};

/* ============================================================================
 * GLSL SHADERS — Draw Call #1: Full-Screen 18-Theme Procedural 3D World Backdrop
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

float pineCanopy(float x, float freq, float seed) {
  float id = floor(x * freq);
  float fx = fract(x * freq) - 0.5;
  float h = 0.07 + hash21(vec2(id, seed)) * 0.15;
  float trunkX = (hash21(vec2(id + 13.0, seed)) - 0.5) * 0.25;
  float dx = abs(fx - trunkX);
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

  float localHorizon = horizon;
  if (tid == 5.0) {
    float hx = p.x + camShift.x * 0.65;
    localHorizon = horizon + 0.045 * sin(hx * 3.8 + 0.4) + 0.025 * cos(hx * 7.2 - 0.7);
  }

  // === 18 BESPOKE 3D THEME SKY & HORIZON WORLDS ===
  if (tid == 0.0) {
    vec2 sunPos = vec2(0.24 - camShift.x * 0.35, horizon + 0.34);
    float sr = length(p - sunPos);
    col += vec3(1.0, 0.96, 0.72) * (smoothstep(0.11, 0.07, sr) * 0.85 + exp(-sr * 3.8) * 0.42);
    float rayCoord = (p.x - sunPos.x) * 6.5 - (p.y - sunPos.y) * 3.2;
    float rays = pow(0.5 + 0.5 * sin(rayCoord * 2.4 + sin(rayCoord * 0.9)), 3.0);
    col += vec3(1.0, 0.96, 0.74) * rays * smoothstep(0.95, 0.0, sr) * (0.16 + uAudio * 0.14);

    float farH = horizon + 0.10 + 0.045 * sin((p.x + camShift.x * 0.2) * 3.4) + pineCanopy(p.x + camShift.x * 0.22, 16.0, 1.0) * 0.55;
    if (p.y < farH && p.y > horizon - 0.05) col = mix(col, vec3(0.32, 0.56, 0.38), 0.65);
    float midH = horizon + 0.03 + pineCanopy(p.x + camShift.x * 0.48, 9.5, 4.0) * 0.95;
    if (p.y < midH && p.y > horizon - 0.05) {
      float rimLit = smoothstep(midH - 0.02, midH, p.y);
      col = mix(vec3(0.12, 0.38, 0.19), vec3(0.36, 0.68, 0.34), rimLit * 0.7);
    }
    if (abs(p.x) > 0.36) {
      float nearH = horizon + 0.06 + pineCanopy(p.x + camShift.x * 0.85, 5.2, 9.0) * 1.45;
      if (p.y < nearH && p.y > horizon - 0.06) {
        col = mix(col, vec3(0.07, 0.24, 0.12), smoothstep(0.36, 0.52, abs(p.x)));
      }
    }
    vec2 muv = (p + vec2(camShift.x * 0.4, -uTime * 0.04)) * 18.0;
    float mrnd = hash21(floor(muv));
    if (mrnd > 0.90 && p.y > horizon) {
      col += vec3(1.0, 0.96, 0.62) * smoothstep(0.22, 0.0, length(fract(muv) - 0.5)) * 0.55;
    }

  } else if (tid == 1.0) {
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
    col += vec3(0.42, 0.12, 0.72) * exp(-length(p - vec2(0.0, horizon + 0.15)) * 1.6) * 0.38;
    vec2 rp = p - vec2(-camShift.x * 0.42, horizon + 0.14);
    float a = atan(rp.y, rp.x) + uTime * 0.22;
    float oct = cos(floor(0.5 + a / 0.785398) * 0.785398 - a) * length(rp);
    float rings = smoothstep(0.014, 0.0, abs(fract(oct * 7.2 - uLow * 0.25) - 0.5) - 0.02);
    float mask = smoothstep(0.62, 0.10, oct);
    col += vec3(1.0, 0.56, 0.10) * rings * mask * (0.72 + uLow * 0.58);
    float pxAbs = abs(p.x + camShift.x * 0.3);
    if (pxAbs > 0.52) {
      float pylon = smoothstep(0.52, 0.58, pxAbs);
      vec3 armor = vec3(0.28, 0.10, 0.52);
      float vent = smoothstep(0.012, 0.0, abs(fract(p.y * 11.0) - 0.5) - 0.04) * step(0.58, pxAbs) * step(pxAbs, 0.65);
      float trim = smoothstep(0.015, 0.0, abs(pxAbs - 0.54));
      col = mix(col, armor + vec3(0.55, 1.0, 0.18) * vent * 0.85 + vec3(1.0, 0.54, 0.10) * trim * 0.9, pylon * 0.88);
    }

  } else if (tid == 3.0) {
    float bxFar = floor((p.x + camShift.x * 0.25) * 14.0);
    float bhFar = horizon + 0.06 + hash21(vec2(bxFar, 3.0)) * 0.26;
    if (p.y < bhFar && p.y > horizon - 0.04) col = vec3(0.04, 0.09, 0.22);
    float bx = floor((p.x + camShift.x * 0.52) * 8.5);
    float bh = horizon + 0.10 + hash21(vec2(bx, 7.0)) * 0.38;
    if (p.y < bh && p.y > horizon - 0.04 && abs(p.x) > 0.20) {
      vec3 bCol = vec3(0.05, 0.13, 0.28);
      vec2 wuv = fract(vec2((p.x + camShift.x * 0.52) * 42.0, p.y * 34.0));
      float winOn = step(0.52, hash21(vec2(floor((p.x + camShift.x * 0.52) * 42.0), floor(p.y * 34.0))));
      float winBox = step(0.22, wuv.x) * step(wuv.x, 0.78) * step(0.25, wuv.y) * step(wuv.y, 0.75);
      col = bCol + vec3(1.0, 0.86, 0.55) * winOn * winBox * 0.68;
    }
    float beaconX = (bx + 0.5) / 8.5 - camShift.x * 0.52;
    if (abs(p.x) > 0.22 && bh > horizon + 0.34) {
      float bDist = length(p - vec2(beaconX, bh + 0.015));
      col += vec3(1.0, 0.15, 0.20) * exp(-bDist * 60.0) * (0.6 + 0.4 * sin(uTime * 3.5 + bx));
    }
    float cat1 = abs(p.y - (horizon + 0.28 - 0.18 * (1.0 - p.x * p.x)));
    float cat2 = abs(p.y - (horizon + 0.19 - 0.12 * (1.0 - (p.x + 0.12) * (p.x + 0.12))));
    col += vec3(0.90, 0.96, 1.0) * (smoothstep(0.0045, 0.0, cat1) * 0.52 + smoothstep(0.0035, 0.0, cat2) * 0.34);

  } else if (tid == 4.0) {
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
    float cl = vnoise((p + vec2(camShift.x * 0.15, 0.0)) * vec2(4.5, 6.5));
    col = mix(col, vec3(1.0, 0.97, 0.98), smoothstep(0.52, 0.78, cl) * step(horizon + 0.10, p.y) * 0.55);
    float h1x = p.x + camShift.x * 0.28;
    float hill1 = horizon + 0.15 + 0.065 * sin(h1x * 3.1 + 1.2) + 0.03 * cos(h1x * 6.4);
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
      vec2 wRot = vec2(h1x + p.y, h1x - p.y) * 18.0;
      vec2 wg = abs(fract(wRot) - 0.5);
      float wLine = smoothstep(0.11, 0.03, min(wg.x, wg.y));
      float hillShade = clamp((p.y - localHorizon) * 4.5, 0.0, 1.0);
      vec3 coneBase = mix(vec3(0.84, 0.62, 0.36), vec3(0.94, 0.76, 0.48), hillShade);
      col = mix(coneBase, vec3(0.64, 0.40, 0.18), wLine * 0.52);
    }

  } else if (tid == 6.0) {
    float cl = vnoise((p + vec2(camShift.x * 0.2, 0.0)) * vec2(4.2, 6.0));
    col = mix(col, vec3(1.0, 0.98, 1.0), smoothstep(0.48, 0.76, cl) * step(horizon, p.y) * 0.62);
    for (float i = 0.0; i < 6.0; i += 1.0) {
      float sx = (mod(i, 2.0) < 0.5 ? -1.0 : 1.0) * (0.44 + 0.10 * i * 0.5);
      float sy = horizon + 0.10 + sin(uTime * 0.7 + i * 1.9) * 0.05 + mod(i, 3.0) * 0.08;
      vec2 dp = p - vec2(sx - camShift.x * 0.45, sy);
      float star = max(exp(-abs(dp.x) * 48.0) * exp(-abs(dp.y) * 14.0), exp(-abs(dp.y) * 48.0) * exp(-abs(dp.x) * 14.0));
      vec3 sCol = mod(i, 2.0) < 0.5 ? vec3(1.0, 0.32, 0.62) : vec3(0.42, 0.80, 1.0);
      col = mix(col, sCol, clamp(star * 0.85, 0.0, 0.85));
    }

  } else if (tid == 7.0) {
    vec2 sunPos = vec2(0.32 - camShift.x * 0.3, horizon + 0.22);
    float sr = length(p - sunPos);
    col += vec3(1.0, 0.84, 0.44) * (smoothstep(0.15, 0.11, sr) * 0.90 + exp(-sr * 4.2) * 0.45);
    float cl = vnoise((p + vec2(camShift.x * 0.18, 0.0)) * vec2(3.8, 7.2));
    col = mix(col, vec3(1.0, 0.94, 0.84), smoothstep(0.54, 0.80, cl) * step(horizon + 0.06, p.y) * 0.45);
    float cape = horizon + 0.075 * smoothstep(-0.18, -0.78, p.x + camShift.x * 0.3) * (0.7 + 0.3 * sin(p.x * 9.0));
    if (p.y < cape && p.y > horizon - 0.02) col = vec3(0.16, 0.46, 0.42);

  } else if (tid == 8.0) {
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
    float archR = length(p - vec2(-camShift.x * 0.3, horizon - 0.05));
    float ribs = smoothstep(0.016, 0.0, abs(fract(archR * 5.0) - 0.5) - 0.025) * step(horizon, p.y);
    col = mix(col, vec3(0.0, 0.34, 0.68), ribs * 0.32);
    float sideBeacon = smoothstep(0.58, 0.86, abs(p.x));
    col += mix(vec3(0.0, 0.38, 0.82), vec3(0.88, 0.10, 0.16), step(0.0, p.x)) * sideBeacon * 0.24;

  } else if (tid == 10.0) {
    float strip = step(horizon, p.y) * step(p.y, horizon + 0.075);
    float chev = step(0.5, fract((p.x + camShift.x * 0.4) * 9.0 + (p.y - horizon) * 14.0));
    col = mix(col, vec3(0.94, 1.0, 0.0), strip * chev * (0.58 + uLow * 0.35));
    float sweepAng = sin(uTime * 0.9) * 0.65;
    vec2 sp = p - vec2(-camShift.x * 0.3, horizon);
    float dSweep = abs(sp.x * cos(sweepAng) - sp.y * sin(sweepAng));
    col += vec3(0.0, 1.0, 0.45) * exp(-dSweep * 18.0) * step(horizon, p.y) * 0.25;

  } else if (tid == 11.0) {
    vec2 tp = p - vec2(-camShift.x * 0.35, horizon);
    float tr = length(tp);
    float tang = atan(max(0.0, tp.y), tp.x);
    float rays = smoothstep(0.16, 0.0, abs(fract(tang * 5.093) - 0.5)) * smoothstep(0.62, 0.06, tr) * step(horizon, p.y);
    float arch = (smoothstep(0.009, 0.0, abs(tr - 0.26)) + smoothstep(0.007, 0.0, abs(tr - 0.42)) * 0.7) * step(horizon, p.y);
    col += vec3(0.88, 0.72, 0.30) * (rays * 0.30 + arch * 0.48);

  } else if (tid == 12.0) {
    vec2 rp = p - vec2(-camShift.x * 0.3, horizon - 0.05);
    float rr = length(rp);
    if (p.y > horizon && rr > 0.26 && rr < 0.44) {
      float rt = (rr - 0.26) / 0.18;
      vec3 rb = mix(mix(vec3(0.64, 0.88, 1.0), vec3(0.84, 0.72, 1.0), smoothstep(0.0, 0.5, rt)),
                    vec3(1.0, 0.76, 0.88), smoothstep(0.5, 1.0, rt));
      col = mix(col, rb, sin(rt * 3.14159) * 0.48);
    }
    float cl = vnoise((p + vec2(camShift.x * 0.22, 0.0)) * vec2(4.0, 5.5));
    col = mix(col, vec3(1.0, 0.96, 1.0), smoothstep(0.45, 0.74, cl) * step(horizon - 0.02, p.y) * 0.58);

  } else if (tid == 13.0) {
    float bx = p.x + camShift.x * 0.35;
    float stepH = horizon + 0.04 + 0.06 * floor(fract(sin(floor(bx * 6.0) * 12.9) * 43758.5) * 3.0);
    if (p.y < stepH && p.y > horizon - 0.02) col = mix(col, vec3(0.00, 0.45, 0.70), 0.26);
    float cr = length(p - vec2(-camShift.x * 0.3, horizon + 0.10));
    col = mix(col, vec3(0.84, 0.37, 0.00), smoothstep(0.007, 0.0, abs(cr - 0.32)) * 0.48);

  } else if (tid == 14.0) {
    vec2 hd = fract((p + camShift * 0.15) * 34.0) - 0.5;
    float dots = smoothstep(0.26, 0.16, length(hd)) * smoothstep(horizon, horizon + 0.48, p.y);
    col = mix(col, vec3(0.96, 0.76, 0.16), dots * 0.32);
    vec2 mp = p - vec2(-camShift.x * 0.4, horizon + 0.14);
    float mang = atan(mp.y, mp.x);
    float spokes = smoothstep(0.06, 0.0, abs(fract(mang * 7.639 + sin(floor(mang * 12.0)) * 0.12) - 0.5));
    col = mix(col, vec3(0.88, 0.14, 0.26), spokes * smoothstep(0.24, 0.62, length(mp)) * (0.24 + uAudio * 0.22));
    float cx = p.x + camShift.x * 0.38;
    float ch = horizon + 0.06 + hash21(vec2(floor(cx * 10.0), 4.0)) * 0.16;
    if (p.y < ch && p.y > horizon - 0.02) {
      float inkEdge = smoothstep(0.01, 0.0, abs(p.y - ch));
      col = mix(vec3(0.14, 0.38, 0.90), vec3(0.06, 0.06, 0.08), inkEdge);
    }

  } else if (tid == 15.0) {
    vec2 moonP = p - vec2(0.28 - camShift.x * 0.3, horizon + 0.24);
    col = mix(col, vec3(0.84, 0.09, 0.24), smoothstep(0.14, 0.132, length(moonP)) * 0.88);
    vec2 mp = p - vec2(-camShift.x * 0.4, horizon + 0.14);
    float mang = atan(mp.y, mp.x);
    float spokes = smoothstep(0.055, 0.0, abs(fract(mang * 8.2 + sin(floor(mang * 11.0)) * 0.14) - 0.5));
    col = mix(col, vec3(0.08, 0.08, 0.10), spokes * smoothstep(0.26, 0.64, length(mp)) * (0.22 + uAudio * 0.24));
    float mx = p.x + camShift.x * 0.32;
    float mh = horizon + 0.05 + 0.11 * abs(sin(mx * 3.8)) + 0.04 * sin(mx * 11.5);
    if (p.y < mh && p.y > horizon - 0.02) {
      col = mix(vec3(0.16, 0.16, 0.19), vec3(0.06, 0.06, 0.08), smoothstep(mh - 0.02, mh, p.y));
    }

  } else if (tid == 16.0) {
    float ar = length(p - vec2(-camShift.x * 0.32, horizon + 0.20));
    col = mix(col, vec3(0.98, 0.62, 0.76), smoothstep(0.18, 0.14, ar) * 0.68);
    col += vec3(0.92, 0.76, 0.28) * exp(-ar * 4.8) * 0.28;
    float th = horizon + 0.05 + 0.055 * sin((p.x + camShift.x * 0.25) * 4.2);
    if (p.y < th && p.y > horizon - 0.02) col = mix(col, vec3(0.12, 0.54, 0.52), 0.55);
    for (float s = -1.0; s <= 1.0; s += 2.0) {
      vec2 bp = p - vec2(s * 0.66 - camShift.x * 0.4, horizon + 0.28);
      float bl = length(bp);
      col = mix(col, vec3(1.0, 0.64, 0.80), smoothstep(0.22, 0.06, bl) * (0.45 + 0.35 * vnoise(bp * 24.0)));
    }

  } else {
    vec2 rp = p - vec2(-camShift.x * 0.35, horizon + 0.14);
    col = mix(col, uRimCol, smoothstep(0.01, 0.0, abs(length(rp) - 0.26)) * 0.65);
  }

  // === 18 BESPOKE 3D RAY-PROJECTED PERSPECTIVE FLOORS / LANDSCAPES ===
  if (p.y < localHorizon) {
    float dy = max(0.012, localHorizon - p.y);
    float z = 0.85 / dy;
    float x = (p.x + camShift.x * 1.15) * z;
    float zScroll = z - uTime * (0.25 + uAudio * 0.9);
    float fog = exp(-z * 0.095);

    vec3 fl = uFloorCol;

    if (tid == 0.0) {
      float pathCurve = sin(z * 0.35) * 1.1;
      float onPath = smoothstep(1.35, 0.45, abs(x - pathCurve));
      float moss = vnoise(vec2(x * 1.4, z * 1.4));
      vec3 forestGround = mix(vec3(0.14, 0.38, 0.18), vec3(0.24, 0.54, 0.25), moss);
      vec3 trailCol = mix(vec3(0.56, 0.42, 0.26), vec3(0.72, 0.56, 0.36), vnoise(vec2(x * 3.2, z * 1.8)));
      fl = mix(forestGround, trailCol, onPath * 0.85);
      float dapple = smoothstep(0.52, 0.82, vnoise(vec2(x * 0.85 + sin(uTime * 0.25) * 0.2, z * 0.85)));
      fl += vec3(0.95, 0.92, 0.54) * dapple * 0.24;

    } else if (tid == 5.0) {
      float hillWave = sin(x * 0.65 + 0.5) * cos(z * 0.55) + 0.45 * sin(x * 1.25 - z * 0.9);
      float zDisplaced = z + hillWave * 0.28;
      vec2 wRot = vec2(x + zDisplaced, x - zDisplaced) * 1.15;
      vec2 wg = abs(fract(wRot) - 0.5);
      float rib = smoothstep(0.12, 0.03, min(wg.x, wg.y));
      float slopeShade = clamp(hillWave * 0.38 + 0.58, 0.25, 1.0);
      vec3 bakedGold = mix(vec3(0.78, 0.54, 0.28), vec3(0.97, 0.81, 0.54), slopeShade);
      fl = mix(bakedGold, vec3(0.58, 0.34, 0.14), rib * 0.65);
      float valleyPool = smoothstep(-0.55, -0.95, hillWave);
      fl = mix(fl, vec3(1.0, 0.72, 0.84), valleyPool * 0.36);

    } else if (tid == 6.0) {
      vec2 qRot = vec2(x + z, x - z) * 0.72;
      vec2 qf = fract(qRot);
      float puff = pow(max(0.0, sin(qf.x * 3.14159) * sin(qf.y * 3.14159)), 0.65);
      float nx = cos(qf.x * 3.14159) * sin(qf.y * 3.14159);
      float ny = sin(qf.x * 3.14159) * cos(qf.y * 3.14159);
      float domeLit = clamp(0.65 + (nx * -0.45 + ny * 0.55) * 0.42 + puff * 0.24, 0.0, 1.15);
      float chk = mod(floor(qRot.x) + floor(qRot.y), 2.0);
      vec3 plushCol = mix(vec3(1.0, 0.78, 0.88), vec3(1.0, 0.90, 0.95), chk);
      fl = plushCol * domeLit;
      vec2 seam = abs(qf - 0.5);
      float seamLine = smoothstep(0.45, 0.495, max(seam.x, seam.y));
      fl = mix(fl, vec3(0.92, 0.34, 0.60), seamLine * 0.62);
      vec2 corner = min(qf, 1.0 - qf);
      fl = mix(fl, vec3(1.0, 0.98, 1.0), smoothstep(0.11, 0.05, length(corner)) * 0.85);

    } else if (tid == 7.0) {
      float shoreLine = -0.35 + sin(z * 0.45 + 0.6) * 1.05 + sin(uTime * 1.15 + z * 0.25) * 0.28;
      float sandToSea = smoothstep(shoreLine - 0.42, shoreLine + 0.42, x);
      float ripple = sin(x * 4.5 + z * 2.2) * 0.5 + 0.5;
      float grain = vnoise(vec2(x * 6.0, z * 6.0));
      vec3 drySand = mix(vec3(0.91, 0.78, 0.54), vec3(0.98, 0.88, 0.66), ripple * 0.65 + grain * 0.35);
      float wetZone = smoothstep(shoreLine - 1.3, shoreLine, x) * (1.0 - sandToSea);
      vec3 sandCol = mix(drySand, vec3(0.74, 0.58, 0.36), wetZone * 0.65);
      float w1 = sin(x * 1.8 + uTime * 1.7) * cos(z * 1.4 - uTime * 1.2);
      float w2 = sin(x * 3.1 - z * 2.2 + uTime * 2.1) * 0.5;
      float wave = (w1 + w2) * (0.5 + uLow * 0.55);
      vec3 seaCol = mix(vec3(0.03, 0.46, 0.66), vec3(0.14, 0.82, 0.90), clamp(wave * 0.5 + 0.5, 0.0, 1.0));
      float glitter = pow(max(0.0, wave), 4.0) * exp(-abs(p.x - 0.32) * 3.6);
      seaCol += vec3(1.0, 0.92, 0.64) * glitter * 1.35;
      fl = mix(sandCol, seaCol, sandToSea);
      float foamBand = exp(-pow((x - shoreLine) * 3.6, 2.0));
      float lace = smoothstep(0.32, 0.75, vnoise(vec2(x * 4.5, z * 4.5 - uTime * 0.8)));
      fl = mix(fl, vec3(0.98, 0.99, 1.0), foamBand * (0.55 + 0.45 * lace));

    } else if (tid == 2.0) {
      vec2 g = abs(fract(vec2(x, z) * 0.95) - 0.5);
      float line = smoothstep(0.045 + 0.004 * z, 0.0, min(g.x, g.y));
      fl = mix(vec3(0.22, 0.07, 0.44), vec3(0.32, 0.11, 0.58), step(0.5, fract(z * 0.45)));
      fl = mix(fl, uGridCol, line * (0.85 + uLow * 0.5));
      float rail = smoothstep(0.12, 0.02, abs(abs(x) - 1.35));
      fl += vec3(0.55, 1.0, 0.18) * rail * (0.65 + uAudio * 0.45);

    } else if (tid == 11.0) {
      float chk = mod(floor(x * 0.75) + floor(z * 0.75), 2.0);
      fl = mix(vec3(0.07, 0.07, 0.10), vec3(0.36, 0.34, 0.33), chk);
      vec2 g = abs(fract(vec2(x, z) * 0.75) - 0.5);
      fl = mix(fl, uGridCol, smoothstep(0.04, 0.0, min(g.x, g.y)) * 0.75);

    } else if (tid == 12.0) {
      float m1 = vnoise(vec2(x * 0.65, z * 0.65 - uTime * 0.18));
      float m2 = sin(x * 1.4 + z * 1.1 + uTime * 0.6) * 0.5 + 0.5;
      fl = mix(vec3(0.92, 0.86, 1.0), vec3(1.0, 0.88, 0.96), m1);
      fl = mix(fl, vec3(0.82, 0.94, 1.0), m2 * 0.35);

    } else if (tid == 16.0) {
      float rip = sin(length(vec2(x * 0.8, z - 4.0)) * 3.8 - uTime * 1.6) * 0.5 + 0.5;
      fl = mix(vec3(0.56, 0.84, 0.80), vec3(0.78, 0.95, 0.92), rip * 0.6);
      fl = mix(fl, vec3(0.94, 0.78, 0.30), smoothstep(0.90, 0.98, rip) * 0.45);

    } else {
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

/* ============================================================================
 * GLSL SHADERS — Shared Offscreen WebGL2 Per-Bar Instanced 3D Beat Sculptures
 * ========================================================================== */
const BEAT_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec2 aUv;

// Per-instance attributes (12 floats = 3 vec4s per beat, local to .bar-visual!)
layout(location = 3) in vec4 iRect;    // cx (local px), cy (local px), w (px), h (px)
layout(location = 4) in vec4 iMotion;  // depthZ (px), popZ (px), pulse (0..1), flags (rest/accent)
layout(location = 5) in vec4 iColor;   // r, g, b, emissiveBoost

uniform vec2 uRes;      // bar canvas local width, height (CSS px)
uniform float uDepth;
uniform vec2 uCamTilt;  // Z-only parallax shear so z=0 base stays 100% locked!
uniform vec2 uDeckRot;  // local 3D beat rotation (rx, ry) in radians

out vec3 vNorm;
out vec3 vWorldPos;
out vec3 vLocalPos;
out vec2 vUv;
out vec3 vBaseCol;
out float vEmissive;
out float vRest;
out float vAccent;

mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1,0,0, 0,c,-s, 0,s,c); }
mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c,0,s, 0,1,0, -s,0,c); }

void main() {
  float cx = iRect.x;
  float cy = iRect.y;
  float w  = iRect.z;
  float h  = iRect.w;
  float dz = iMotion.x;
  float pz = iMotion.y;
  float pulse = iMotion.z;
  float flags = iMotion.w;

  float isRest = step(0.5, mod(floor(flags), 2.0));
  float isAccent = step(1.5, mod(floor(flags), 4.0));

  // Local 3D beat geometry anchored at z=0, extruding toward +Z
  vec3 scaled = vec3(aPos.x * w, aPos.y * h, (aPos.z + 0.5) * dz);
  mat3 R = rotY(uDeckRot.y + pulse * 0.22 * uDepth) * rotX(uDeckRot.x - pulse * 0.30 * uDepth);
  vec3 rotP = R * scaled;

  // Straight-on pixel-locked perspective camera aligned to bar canvas center!
  float fovRad = 0.5585; // 32 deg -> crisp architectural perspective without edge distortion
  float t = 1.0 / tan(fovRad * 0.5);
  float camDist = max(420.0, (uRes.y * 0.5) * t);

  // Subtle parallax shear strictly on extruded front face (z > 0) so base stays 100% glued!
  float zExt = max(0.0, rotP.z + pz);
  vec2 zShear = uCamTilt * (zExt / max(220.0, camDist)) * 0.36;
  vec3 worldP = vec3(cx + rotP.x + zShear.x, cy + rotP.y + zShear.y, pz + rotP.z);

  vNorm = normalize(R * aNorm);
  vWorldPos = worldP;
  vLocalPos = aPos;
  vUv = aUv;
  vBaseCol = iColor.rgb;
  vEmissive = iColor.a + pulse * 1.05;
  vRest = isRest;
  vAccent = isAccent;

  // Exact pixel-to-NDC mapping at z = 0 with true 3D perspective foreshortening for z > 0!
  float persp = camDist / max(40.0, camDist - worldP.z);
  float ndcX = (worldP.x * persp) / max(1.0, uRes.x * 0.5);
  float ndcY = (worldP.y * persp) / max(1.0, uRes.y * 0.5);
  float ndcZ = clamp(-worldP.z / 300.0, -0.98, 0.98);
  gl_Position = vec4(ndcX, ndcY, ndcZ, 1.0);
}`;

const BEAT_FS = `#version 300 es
precision highp float;

in vec3 vNorm;
in vec3 vWorldPos;
in vec3 vLocalPos;
in vec2 vUv;
in vec3 vBaseCol;
in float vEmissive;
in float vRest;
in float vAccent;

uniform vec3 uKeyCol;
uniform vec3 uFillCol;
uniform vec3 uRimCol;
uniform vec3 uLightPos;
uniform float uStyle;   // 0=standard, 1=neon-edge, 2=ice-cream-sandwich, 3=comic-cel, 4=glossy
uniform float uSpecStr;
uniform float uRough;
uniform float uAudio;

out vec4 fragColor;

void main() {
  vec3 N = normalize(vNorm);
  vec3 V = normalize(vec3(0.0, 0.0, 720.0) - vWorldPos);
  vec3 L1 = normalize(uLightPos - vWorldPos);
  vec3 L2 = normalize(vec3(-520.0, 220.0, 480.0) - vWorldPos);
  vec3 L3 = normalize(vec3(480.0, -240.0, 420.0) - vWorldPos);

  vec3 base = vBaseCol;

  // Ice Cream Theme (style 2): True 3-layer chocolate wafer + thick pastel cream sandwich!
  if (uStyle > 1.5 && uStyle < 2.5 && vRest < 0.5) {
    float ay = abs(vLocalPos.y);
    if (ay > 0.24) {
      float dimple = sin(vLocalPos.x * 26.0) * sin(vLocalPos.z * 26.0) * 0.06;
      base = vec3(0.28, 0.14, 0.07) + dimple;
    } else {
      base = mix(vBaseCol, vec3(1.0, 0.96, 0.92), 0.22);
    }
  }

  float diff1 = max(dot(N, L1), 0.0);
  float diff2 = max(dot(N, L2), 0.0);
  float diff3 = max(dot(N, L3), 0.0);

  if (uStyle > 2.5 && uStyle < 3.5) {
    diff1 = diff1 > 0.6 ? 1.0 : diff1 > 0.25 ? 0.62 : 0.34;
    diff2 *= 0.45;
  }

  vec3 H = normalize(L1 + V);
  float spec = pow(max(dot(N, H), 0.0), uRough) * uSpecStr;
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.4);

  vec3 lit = base * (0.40 + diff1 * 0.72 * uKeyCol + diff2 * 0.34 * uFillCol + diff3 * 0.26 * uRimCol)
           + uKeyCol * spec
           + uRimCol * fresnel * (0.42 + vEmissive * 0.50)
           + base * (vEmissive * 0.56 + uAudio * 0.12);

  vec2 edgeDist = abs(vUv - 0.5);
  float border = smoothstep(0.41, 0.495, max(edgeDist.x, edgeDist.y));
  if (uStyle > 0.5 && uStyle < 1.5) {
    vec3 edgeCol = vAccent > 0.5 ? uRimCol : mix(uFillCol, uRimCol, 0.45);
    lit = mix(lit, edgeCol * (1.28 + vEmissive * 0.55), border * (vRest > 0.5 ? 0.38 : 0.88));
  } else if (uStyle > 2.5 && uStyle < 3.5) {
    lit = mix(lit, vec3(0.06, 0.06, 0.08), border * 0.94);
  } else if (vAccent > 0.5) {
    lit = mix(lit, uRimCol * 1.18, border * 0.58);
  } else {
    lit += vec3(0.16) * border * (1.0 - vRest);
  }

  float alpha = vRest > 0.5 ? 0.46 : 0.99;
  fragColor = vec4(lit, alpha);
}`;

/* ============================================================================
 * GLSL SHADERS — Per-Bar Additive Theme Flair Bursts & Playhead Laser Scanners
 * ========================================================================== */
const FLAIR_VS = `#version 300 es
precision highp float;
const vec2 QUAD[4] = vec2[4](vec2(-1.0,-1.0), vec2(1.0,-1.0), vec2(-1.0,1.0), vec2(1.0,1.0));
layout(location = 0) in vec4 iData;  // cx, cy, size, life
layout(location = 1) in vec4 iColor; // r, g, b, flairType (0=ring,1=laserX,2=octagon,3=silk6,4=star4,5=scannerBar)
uniform vec2 uRes;
out vec2 vLocal;
out vec3 vCol;
out float vLife;
out float vType;
void main() {
  vec2 q = QUAD[gl_VertexID];
  vLocal = q;
  vCol = iColor.rgb;
  vLife = iData.w;
  vType = iColor.a;
  vec2 aspectScale = vType > 4.5 ? vec2(4.0, iData.z) : vec2(iData.z, iData.z);
  vec2 px = iData.xy + q * aspectScale;
  vec2 ndc = (px / max(vec2(1.0), uRes)) * 2.0;
  gl_Position = vec4(ndc.x, ndc.y, 0.0, 1.0);
}`;

const FLAIR_FS = `#version 300 es
precision highp float;
in vec2 vLocal;
in vec3 vCol;
in float vLife;
in float vType;
out vec4 fragColor;
void main() {
  float r = length(vLocal);
  float a = 0.0;
  if (vType > 4.5) {
    a = (1.0 - abs(vLocal.x)) * (1.0 - pow(abs(vLocal.y), 4.0)) * 0.90;
  } else if (vType > 3.5) {
    float s = max(exp(-abs(vLocal.x) * 9.0) * exp(-abs(vLocal.y) * 2.2),
                  exp(-abs(vLocal.y) * 9.0) * exp(-abs(vLocal.x) * 2.2));
    a = s * vLife;
  } else if (vType > 2.5) {
    float ang = atan(vLocal.y, vLocal.x);
    float hex = cos(floor(0.5 + ang / 1.0472) * 1.0472 - ang) * r;
    a = smoothstep(0.08, 0.0, abs(hex - 0.72)) * vLife;
  } else if (vType > 1.5) {
    float ang = atan(vLocal.y, vLocal.x) + (1.0 - vLife) * 0.8;
    float oct = cos(floor(0.5 + ang / 0.785398) * 0.785398 - ang) * r;
    a = smoothstep(0.11, 0.0, abs(oct - 0.76)) * vLife;
  } else if (vType > 0.5) {
    float d1 = abs(vLocal.x + vLocal.y) * 0.707;
    float d2 = abs(vLocal.x - vLocal.y) * 0.707;
    a = max(exp(-d1 * 12.0), exp(-d2 * 12.0)) * smoothstep(1.0, 0.15, r) * vLife;
  } else {
    a = smoothstep(0.12, 0.0, abs(r - 0.76)) * vLife;
  }
  if (a < 0.01) discard;
  fragColor = vec4(vCol * (1.25 + (1.0 - vLife) * 0.4), clamp(a, 0.0, 0.96));
}`;

/* ============================================================================
 * Procedural Indexed 3D Mesh Builders (Box, Hex-Piston, Rounded Cylinder)
 * ========================================================================== */
function buildBoxMesh() {
  const pos = [], norm = [], uv = [], idx = [];
  const faces = [
    [[0,0,1],  [[-0.5,-0.5,0.5],[0.5,-0.5,0.5],[0.5,0.5,0.5],[-0.5,0.5,0.5]]],
    [[0,0,-1], [[0.5,-0.5,-0.5],[-0.5,-0.5,-0.5],[-0.5,0.5,-0.5],[0.5,0.5,-0.5]]],
    [[0,1,0],  [[-0.5,0.5,0.5],[0.5,0.5,0.5],[0.5,0.5,-0.5],[-0.5,0.5,-0.5]]],
    [[0,-1,0], [[-0.5,-0.5,-0.5],[0.5,-0.5,-0.5],[0.5,-0.5,0.5],[-0.5,-0.5,0.5]]],
    [[1,0,0],  [[0.5,-0.5,0.5],[0.5,-0.5,-0.5],[0.5,0.5,-0.5],[0.5,0.5,0.5]]],
    [[-1,0,0], [[-0.5,-0.5,-0.5],[-0.5,-0.5,0.5],[-0.5,0.5,0.5],[-0.5,0.5,-0.5]]],
  ];
  const fuv = [[0,0],[1,0],[1,1],[0,1]];
  let v = 0;
  for (const [n, corners] of faces) {
    for (let i = 0; i < 4; i++) {
      pos.push(...corners[i]); norm.push(...n); uv.push(...fuv[i]);
    }
    idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
    v += 4;
  }
  return { pos: new Float32Array(pos), norm: new Float32Array(norm), uv: new Float32Array(uv), idx: new Uint16Array(idx) };
}

function buildPrismMesh(sides = 6) {
  const pos = [], norm = [], uv = [], idx = [];
  const rad = 0.49;
  const frontCenter = 0;
  pos.push(0, 0, 0.5); norm.push(0, 0, 1); uv.push(0.5, 0.5);
  for (let i = 0; i <= sides; i++) {
    const a = (i / sides) * Math.PI * 2 + (sides === 6 ? Math.PI / 6 : 0);
    const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
    pos.push(x, y, 0.5); norm.push(0, 0, 1); uv.push(x + 0.5, y + 0.5);
  }
  for (let i = 0; i < sides; i++) idx.push(frontCenter, frontCenter + 1 + i, frontCenter + 2 + i);

  let base = pos.length / 3;
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2 + (sides === 6 ? Math.PI / 6 : 0);
    const a1 = ((i + 1) / sides) * Math.PI * 2 + (sides === 6 ? Math.PI / 6 : 0);
    const x0 = Math.cos(a0) * rad, y0 = Math.sin(a0) * rad;
    const x1 = Math.cos(a1) * rad, y1 = Math.sin(a1) * rad;
    const nx = Math.cos((a0 + a1) * 0.5), ny = Math.sin((a0 + a1) * 0.5);
    pos.push(x0, y0, -0.5, x1, y1, -0.5, x1, y1, 0.5, x0, y0, 0.5);
    norm.push(nx, ny, 0, nx, ny, 0, nx, ny, 0, nx, ny, 0);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    base += 4;
  }
  return { pos: new Float32Array(pos), norm: new Float32Array(norm), uv: new Float32Array(uv), idx: new Uint16Array(idx) };
}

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

// Layer 1: Full-screen 3D World Backdrop WebGL2 context
let worldCanvas = null;
let wgl = null;
let worldProg = null;
let worldVao = null;
let wLoc = {};

// Layer 2: ONE Shared Offscreen WebGL2 Beat Engine -> blits into per-bar child 2D canvases!
let offCanvas = null;
let bgl = null;
let beatProg = null;
let flairProg = null;
let beatMeshes = {};
let bLoc = {};
let fLoc = {};
let instBuf = null;
let flairVao = null;
let flairBuf = null;
const instData = new Float32Array(MAX_INSTANCES * 12);
const flairData = new Float32Array(MAX_FLAIRS * 8);

// Per-Bar Records (pure local offsetLeft/offsetTop inside each .bar-visual -> ZERO scroll lag!)
let barRecords = []; // { barKey, t, b, barEl, canvas, ctx2d, cssW, cssH, pw, ph, beats: [...] }
const beatByKey = new Map();
const activeScanners = new Map(); // "t:b" -> beatKey
const flairByBar = new Map();     // "t:b" -> [{ lx, ly, size, life, r, g, b, type }]
let structureDirty = true;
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
let cachedRandPal = null;
let lastTiltRx = '';
let lastTiltRy = '';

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
    highlight: pick('--Highlight', [0.5, 0.88, 0.63]),
    alt1: pick('--Alt1', [0.27, 0.51, 0.71]),
    alt2: pick('--Alt2', [0.86, 0.08, 0.24]),
  };
}

let isSoftwareGL = false;

function getBeatDpr() {
  if (isSoftwareGL) return 1.0;
  const raw = window.devicePixelRatio || 1;
  return Math.min(window.innerWidth <= 767 ? 1.25 : 1.5, Math.max(1, raw));
}

function bindContextRecovery() {
  if (contextListenersBound) return;
  contextListenersBound = true;
  if (worldCanvas) {
    worldCanvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      stopLoop();
      wgl = null; worldProg = null; worldVao = null;
    });
    worldCanvas.addEventListener('webglcontextrestored', () => {
      webglFailed = false;
      if (depthPct > 0 && !isSuppressed() && initWebGL2()) {
        structureDirty = true;
        applyDepthCSS();
        wake(20);
      }
    });
  }
  if (offCanvas) {
    offCanvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      stopLoop();
      bgl = null; beatProg = null; flairProg = null; beatMeshes = {}; instBuf = null; flairVao = null; flairBuf = null;
    });
    offCanvas.addEventListener('webglcontextrestored', () => {
      webglFailed = false;
      if (depthPct > 0 && !isSuppressed() && initWebGL2()) {
        structureDirty = true;
        applyDepthCSS();
        wake(20);
      }
    });
  }
}

function initWebGL2() {
  if (wgl && bgl) return true;
  if (webglFailed) return false;
  try {
    // Remove any legacy fixed beat overlay canvas
    document.getElementById('theme-3d-beat-canvas')?.remove();

    // 1. World Backdrop Canvas (z-index: 1)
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
    const dbg = wgl.getExtension('WEBGL_debug_renderer_info');
    const rName = String(dbg ? wgl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : wgl.getParameter(wgl.RENDERER) || '');
    isSoftwareGL = /SwiftShader|llvmpipe|Software|Microsoft Basic Render/i.test(rName);
    worldProg = compileProgram(wgl, WORLD_VS, WORLD_FS);
    worldVao = wgl.createVertexArray();
    for (const u of ['uRes','uTime','uDepth','uTheme','uAudio','uLow','uLight','uSkyTop','uSkyBot','uFloorCol','uGridCol','uRimCol','uFillCol']) {
      wLoc[u] = wgl.getUniformLocation(worldProg, u);
    }

    // 2. Single Shared Off-Screen WebGL2 Beat Renderer (blits cleanly into per-bar child canvases!)
    if (!offCanvas) {
      offCanvas = document.createElement('canvas');
      offCanvas.width = 512;
      offCanvas.height = 160;
    }
    bgl = offCanvas.getContext('webgl2', { alpha: true, antialias: true, depth: true, stencil: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    if (!bgl) throw new Error('WebGL2 beat context unavailable');
    beatProg = compileProgram(bgl, BEAT_VS, BEAT_FS);
    flairProg = compileProgram(bgl, FLAIR_VS, FLAIR_FS);

    for (const u of ['uRes','uDepth','uCamTilt','uDeckRot','uKeyCol','uFillCol','uRimCol','uLightPos','uStyle','uSpecStr','uRough','uAudio']) {
      bLoc[u] = bgl.getUniformLocation(beatProg, u);
    }
    fLoc.uRes = bgl.getUniformLocation(flairProg, 'uRes');

    instBuf = bgl.createBuffer();
    bgl.bindBuffer(bgl.ARRAY_BUFFER, instBuf);
    bgl.bufferData(bgl.ARRAY_BUFFER, instData.byteLength, bgl.DYNAMIC_DRAW);

    const makeShapeVao = (mesh) => {
      const vao = bgl.createVertexArray();
      bgl.bindVertexArray(vao);
      const bindStatic = (loc, arr, size) => {
        const buf = bgl.createBuffer();
        bgl.bindBuffer(bgl.ARRAY_BUFFER, buf);
        bgl.bufferData(bgl.ARRAY_BUFFER, arr, bgl.STATIC_DRAW);
        bgl.enableVertexAttribArray(loc);
        bgl.vertexAttribPointer(loc, size, bgl.FLOAT, false, 0, 0);
      };
      bindStatic(0, mesh.pos, 3);
      bindStatic(1, mesh.norm, 3);
      bindStatic(2, mesh.uv, 2);

      const ebo = bgl.createBuffer();
      bgl.bindBuffer(bgl.ELEMENT_ARRAY_BUFFER, ebo);
      bgl.bufferData(bgl.ELEMENT_ARRAY_BUFFER, mesh.idx, bgl.STATIC_DRAW);

      bgl.bindBuffer(bgl.ARRAY_BUFFER, instBuf);
      for (let k = 0; k < 3; k++) {
        bgl.enableVertexAttribArray(3 + k);
        bgl.vertexAttribPointer(3 + k, 4, bgl.FLOAT, false, 48, k * 16);
        bgl.vertexAttribDivisor(3 + k, 1);
      }
      bgl.bindVertexArray(null);
      return { vao, count: mesh.idx.length };
    };

    beatMeshes[0] = makeShapeVao(buildBoxMesh());
    beatMeshes[1] = makeShapeVao(buildPrismMesh(6));
    beatMeshes[2] = makeShapeVao(buildPrismMesh(16));

    flairVao = bgl.createVertexArray();
    bgl.bindVertexArray(flairVao);
    flairBuf = bgl.createBuffer();
    bgl.bindBuffer(bgl.ARRAY_BUFFER, flairBuf);
    bgl.bufferData(bgl.ARRAY_BUFFER, flairData.byteLength, bgl.DYNAMIC_DRAW);
    bgl.enableVertexAttribArray(0);
    bgl.vertexAttribPointer(0, 4, bgl.FLOAT, false, 32, 0);
    bgl.vertexAttribDivisor(0, 1);
    bgl.enableVertexAttribArray(1);
    bgl.vertexAttribPointer(1, 4, bgl.FLOAT, false, 32, 16);
    bgl.vertexAttribDivisor(1, 1);
    bgl.bindVertexArray(null);

    bindContextRecovery();
    resizeWorldCanvas();
    return true;
  } catch (err) {
    console.warn('Theme3DStage: WebGL2 unavailable, falling back to CSS 3D depth.', err);
    webglFailed = true;
    return false;
  }
}

function resizeWorldCanvas() {
  if (!worldCanvas || !wgl) return;
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  const dpr = isSoftwareGL ? 0.75 : Math.min(w <= 767 ? 1.0 : 1.25, Math.max(1, window.devicePixelRatio || 1));
  worldCanvas.width = Math.round(w * dpr);
  worldCanvas.height = Math.round(h * dpr);
  wgl.viewport(0, 0, worldCanvas.width, worldCanvas.height);
}

/** Pure local offset inside barEl — 100% immune to page scroll & CSS 3D card tilt! */
function getLocalCenterInBar(beatEl, barEl) {
  let ox = beatEl.offsetLeft;
  let oy = beatEl.offsetTop;
  let cur = beatEl.offsetParent;
  while (cur && cur !== barEl && barEl.contains(cur)) {
    ox += cur.offsetLeft;
    oy += cur.offsetTop;
    cur = cur.offsetParent;
  }
  const w = beatEl.offsetWidth;
  const h = beatEl.offsetHeight;
  return { lx: ox + w * 0.5 + PAD_X, ly: oy + h * 0.5 + PAD_Y, w, h };
}

function removeAllBarCanvases() {
  document.querySelectorAll('#all-tracks-wrapper .d3-bar-gl-canvas').forEach((c) => c.remove());
  barRecords = [];
  beatByKey.clear();
  flairByBar.clear();
}

/** Build/sync per-bar child canvases & beat metadata inside every .bar-visual */
export function sync3DBeatBlocks(force = false) {
  if (!force && !structureDirty) return;
  structureDirty = false;

  const active = depthPct > 0 && !isSuppressed() && !webglFailed;
  if (!active) {
    removeAllBarCanvases();
    return;
  }

  const prevPulses = new Map();
  for (const [k, b] of beatByKey.entries()) {
    if (b.pulse > 0.01) prevPulses.set(k, b.pulse);
  }

  const keepCanvases = new Set();
  const nextRecords = [];
  beatByKey.clear();

  const tracks = AppState.getTracks?.() || [];
  const pal = readThemePaletteRgb();
  cachedRandPal = pal;
  const cycle = [pal.main, pal.accent, pal.alt1, pal.alt2, pal.highlight];
  const anySolo = tracks.some((t) => t.solo);

  for (let tIdx = 0; tIdx < tracks.length; tIdx++) {
    const track = tracks[tIdx];
    const bars = track.barSettings || [];
    const effMuted = Boolean(track.muted) || (anySolo && !track.solo);
    const tCol = cycle[tIdx % cycle.length];

    for (let bIdx = 0; bIdx < bars.length; bIdx++) {
      const bar = bars[bIdx];
      const barEl = document.querySelector(`.bar-visual[data-container-index="${tIdx}"][data-bar-index="${bIdx}"]`);
      if (!barEl) continue;

      let canvas = barEl.querySelector(':scope > .d3-bar-gl-canvas');
      if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.className = 'd3-bar-gl-canvas';
        canvas.setAttribute('aria-hidden', 'true');
        barEl.appendChild(canvas);
      }
      keepCanvases.add(canvas);
      const ctx2d = canvas.getContext('2d');
      if (!ctx2d) continue;

      const slots = getVisualBeatSlots(bar);
      const rests = new Set(bar.rests || []);
      const velocities = bar.velocities || {};
      const slices = bar.beatSlices || {};
      const beatSounds = bar.beatSounds || {};
      const barBeats = [];

      for (const slot of slots) {
        const beatIdx = slot.index;
        const beatEl = barEl.querySelector(`.beat-square[data-beat-index="${beatIdx}"]`);
        if (!beatEl) continue;

        const isRest = rests.has(beatIdx);
        const vel = velocities[beatIdx] ?? (slot.mainBeat ? 0.9 : 0.65);
        const isAccent = !isRest && vel >= 0.95;
        const sliceCount = Number(slices[beatIdx]) || 1;
        const hasCustomSound = !isRest && Boolean(beatSounds[beatIdx]);

        let rgb;
        if (effMuted) rgb = [0.34, 0.36, 0.42];
        else if (isRest) rgb = [pal.bg[0] * 0.5 + 0.25, pal.bg[1] * 0.5 + 0.25, pal.bg[2] * 0.5 + 0.28];
        else if (hasCustomSound) rgb = pal.alt2;
        else if (isAccent) rgb = pal.accent;
        else if (slot.mainBeat) rgb = tCol;
        else rgb = [tCol[0] * 0.58 + pal.highlight[0] * 0.42, tCol[1] * 0.58 + pal.highlight[1] * 0.42, tCol[2] * 0.58 + pal.highlight[2] * 0.42];

        const key = `${tIdx}:${bIdx}:${beatIdx}`;
        const entry = {
          key, barKey: `${tIdx}:${bIdx}`, t: tIdx, b: bIdx, idx: beatIdx, el: beatEl,
          lx: 0, ly: 0, w: 0, h: 0,
          isRest, isAccent, sliceCount,
          r: rgb[0], g: rgb[1], bCol: rgb[2],
          pulse: prevPulses.get(key) || 0,
          hover: 0, press: 0,
        };
        barBeats.push(entry);
        beatByKey.set(key, entry);
      }

      nextRecords.push({
        barKey: `${tIdx}:${bIdx}`, t: tIdx, b: bIdx,
        barEl, canvas, ctx2d,
        cssW: 0, cssH: 0, pw: 0, ph: 0,
        beats: barBeats,
      });
    }
  }

  // Clean up orphaned canvases from removed bars/tracks
  document.querySelectorAll('#all-tracks-wrapper .d3-bar-gl-canvas').forEach((c) => {
    if (!keepCanvases.has(c)) c.remove();
  });

  barRecords = nextRecords;
  wake(20);
}

function trigger3DBeatPulse(trackIndex, barIndex, beatIndex) {
  if (depthPct <= 0 || isSuppressed()) return;
  const barKey = `${trackIndex}:${barIndex}`;
  const key = `${trackIndex}:${barIndex}:${beatIndex}`;
  activeScanners.set(barKey, key);
  const entry = beatByKey.get(key);
  if (entry && !entry.isRest) {
    entry.pulse = 1.0;
    const prof = getProfile(activeTheme);
    let list = flairByBar.get(barKey);
    if (!list) { list = []; flairByBar.set(barKey, list); }
    if (list.length >= 10) list.shift();
    list.push({
      beatKey: key,
      lx: entry.lx, ly: entry.ly,
      size: Math.max(entry.w, entry.h) * 0.68,
      life: 1.0,
      r: prof.rim[0], g: prof.rim[1], b: prof.rim[2],
      type: prof.flair,
    });
  }
  wake(40);
}

function clear3DPlayheads() {
  activeScanners.clear();
  wake(10);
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
    lastTiltRx = '';
    lastTiltRy = '';
    root.style.setProperty('--d3-card-rx', '0deg');
    root.style.setProperty('--d3-card-ry', '0deg');
  }

  const show = norm > 0 && !webglFailed;
  if (worldCanvas) {
    worldCanvas.style.display = show ? 'block' : 'none';
    worldCanvas.style.opacity = show ? String(Math.min(1, 0.35 + norm * 0.65)) : '0';
  }
}

/** Update ONLY GPU-composited deck tilt vars */
function updateCompositorTilt(norm) {
  const cardRx = tiltLocked
    ? `${(4.5 * norm).toFixed(2)}deg`
    : `${((4.5 * norm) + (0.5 - smoothNy) * 9.0 * norm).toFixed(2)}deg`;
  const cardRy = tiltLocked
    ? '0deg'
    : `${((smoothNx - 0.5) * 11.0 * norm).toFixed(2)}deg`;
  if (cardRx === lastTiltRx && cardRy === lastTiltRy) return;
  lastTiltRx = cardRx;
  lastTiltRy = cardRy;
  const root = document.documentElement;
  root.style.setProperty('--d3-card-rx', cardRx);
  root.style.setProperty('--d3-card-ry', cardRy);
}

function wake(frames = 8) {
  dirtyFrames = Math.max(dirtyFrames, isSoftwareGL ? Math.min(frames, 4) : frames);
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

  if (structureDirty) sync3DBeatBlocks(true);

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

  // === DRAW CALL #1: Full-Screen Procedural 18-Theme 3D World Backdrop ===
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

  // === LAYER 2: Single Shared Offscreen WebGL2 -> Per-Bar Child Canvases (ZERO Scroll Lag!) ===
  let anyMoving = false;
  if (bgl && beatProg && barRecords.length > 0) {
    const dpr = getBeatDpr();
    const tiltMul = tiltLocked ? 0 : 1;
    const extrudeBaseZ = 14 + norm * 28;
    const shape = beatMeshes[prof.shape] || beatMeshes[0];

    // Measure local bar sizes & ensure shared offscreen WebGL2 canvas is large enough
    let maxPw = offCanvas.width;
    let maxPh = offCanvas.height;
    for (let rIdx = 0; rIdx < barRecords.length; rIdx++) {
      const rec = barRecords[rIdx];
      if (!rec.barEl.isConnected) continue;
      const bw = rec.barEl.offsetWidth;
      const bh = rec.barEl.offsetHeight;
      if (bw < 8 || bh < 8) { rec.cssW = 0; continue; }
      rec.cssW = bw + PAD_X * 2;
      rec.cssH = bh + PAD_Y * 2;
      rec.pw = Math.max(1, Math.round(rec.cssW * dpr));
      rec.ph = Math.max(1, Math.round(rec.cssH * dpr));
      if (rec.canvas.width !== rec.pw || rec.canvas.height !== rec.ph) {
        rec.canvas.width = rec.pw;
        rec.canvas.height = rec.ph;
      }
      if (rec.pw > maxPw) maxPw = rec.pw;
      if (rec.ph > maxPh) maxPh = rec.ph;
    }
    if (offCanvas.width < maxPw || offCanvas.height < maxPh) {
      offCanvas.width = maxPw;
      offCanvas.height = maxPh;
    }

    bgl.enable(bgl.SCISSOR_TEST);
    const camTiltX = (smoothNx - 0.5) * 145 * norm * tiltMul;
    const camTiltY = (0.5 - smoothNy) * 115 * norm * tiltMul;
    const deckRotX = (0.14 + (0.5 - smoothNy) * 0.22) * norm * tiltMul;
    const deckRotY = ((smoothNx - 0.5) * 0.26) * norm * tiltMul;
    const lightX = (smoothNx - 0.5) * 760;
    const lightY = 240 + (0.5 - smoothNy) * 280;

    for (let rIdx = 0; rIdx < barRecords.length; rIdx++) {
      const rec = barRecords[rIdx];
      if (rec.cssW < 8 || !rec.barEl.isConnected) continue;

      const w = rec.cssW;
      const h = rec.cssH;
      let instCount = 0;

      for (let i = 0; i < rec.beats.length && instCount < MAX_INSTANCES; i++) {
        const st = rec.beats[i];
        if (!st.el?.isConnected) continue;
        const loc = getLocalCenterInBar(st.el, rec.barEl);
        st.lx = loc.lx; st.ly = loc.ly; st.w = loc.w; st.h = loc.h;
        if (st.w < 3 || st.h < 3) continue;

        if (st.pulse > 0.004) {
          st.pulse *= Math.pow(0.032, dt);
          anyMoving = true;
        } else st.pulse = 0;

        const hTarget = hoveredKey === st.key ? 1 : 0;
        const pTarget = pressedKey === st.key ? 1 : 0;
        if (Math.abs(hTarget - st.hover) > 0.01) { st.hover += (hTarget - st.hover) * Math.min(1, dt * 14); anyMoving = true; }
        else st.hover = hTarget;
        if (Math.abs(pTarget - st.press) > 0.01) { st.press += (pTarget - st.press) * Math.min(1, dt * 20); anyMoving = true; }
        else st.press = pTarget;

        const cx = st.lx - w * 0.5;
        const cy = h * 0.5 - st.ly;
        const restMul = st.isRest ? 0.24 : st.isAccent ? 1.30 : 1.0;
        const dz = Math.max(4, extrudeBaseZ * restMul * (1 - st.press * 0.55) + st.hover * 9 * norm + st.pulse * (26 + norm * 32));
        const pz = (st.isRest ? -4 : st.isAccent ? 6 : 0) * norm + st.hover * 7 * norm - st.press * 9 * norm + st.pulse * (20 + norm * 24);
        const flags = (st.isRest ? 1 : 0) + (st.isAccent ? 2 : 0);
        const em = (st.isAccent ? 0.36 : 0.14) + st.hover * 0.24;

        if (st.sliceCount > 1 && !st.isRest) {
          const blades = Math.min(6, st.sliceCount);
          const gap = Math.min(3, st.w * 0.07);
          const bw = Math.max(3, (st.w - gap * (blades - 1)) / blades);
          for (let s = 0; s < blades && instCount < MAX_INSTANCES; s++) {
            const bx = cx - st.w * 0.5 + bw * 0.5 + s * (bw + gap);
            const o = instCount * 12;
            instData[o]     = bx;
            instData[o + 1] = cy;
            instData[o + 2] = bw;
            instData[o + 3] = st.h * 0.92;
            instData[o + 4] = dz * (0.88 + (s % 2) * 0.26);
            instData[o + 5] = pz;
            instData[o + 6] = st.pulse;
            instData[o + 7] = flags | 2;
            instData[o + 8] = prof.rim[0];
            instData[o + 9] = prof.rim[1];
            instData[o + 10] = prof.rim[2];
            instData[o + 11] = em + 0.2;
            instCount++;
          }
        } else {
          const o = instCount * 12;
          instData[o]     = cx;
          instData[o + 1] = cy;
          instData[o + 2] = st.w * (1 + st.pulse * 0.07 - st.press * 0.04);
          instData[o + 3] = st.h * (1 + st.pulse * 0.09 - st.press * 0.04);
          instData[o + 4] = dz;
          instData[o + 5] = pz;
          instData[o + 6] = st.pulse;
          instData[o + 7] = flags;
          instData[o + 8] = st.r;
          instData[o + 9] = st.g;
          instData[o + 10] = st.bCol;
          instData[o + 11] = em;
          instCount++;
        }
      }

      // Render this bar into bottom-left (0, 0, pw, ph) of shared offscreen WebGL2 canvas
      bgl.viewport(0, 0, rec.pw, rec.ph);
      bgl.scissor(0, 0, rec.pw, rec.ph);
      bgl.clearColor(0, 0, 0, 0);
      bgl.clear(bgl.COLOR_BUFFER_BIT | bgl.DEPTH_BUFFER_BIT);

      if (instCount > 0) {
        bgl.enable(bgl.DEPTH_TEST);
        bgl.enable(bgl.BLEND);
        bgl.blendFunc(bgl.SRC_ALPHA, bgl.ONE_MINUS_SRC_ALPHA);

        bgl.useProgram(beatProg);
        bgl.bindBuffer(bgl.ARRAY_BUFFER, instBuf);
        bgl.bufferSubData(bgl.ARRAY_BUFFER, 0, instData.subarray(0, instCount * 12));

        bgl.uniform2f(bLoc.uRes, w, h);
        bgl.uniform1f(bLoc.uDepth, norm);
        bgl.uniform2f(bLoc.uCamTilt, camTiltX, camTiltY);
        bgl.uniform2f(bLoc.uDeckRot, deckRotX, deckRotY);
        bgl.uniform3fv(bLoc.uKeyCol, prof.key);
        bgl.uniform3fv(bLoc.uFillCol, isRand ? randPal.main : prof.fill);
        bgl.uniform3fv(bLoc.uRimCol, isRand ? randPal.accent : prof.rim);
        bgl.uniform3f(bLoc.uLightPos, lightX, lightY, 640);
        bgl.uniform1f(bLoc.uStyle, prof.style);
        bgl.uniform1f(bLoc.uSpecStr, prof.spec);
        bgl.uniform1f(bLoc.uRough, prof.rough);
        bgl.uniform1f(bLoc.uAudio, realEnergy);

        bgl.bindVertexArray(shape.vao);
        bgl.drawElementsInstanced(bgl.TRIANGLES, shape.count, bgl.UNSIGNED_SHORT, 0, instCount);
      }

      // Per-Bar Playhead Laser Scanner + Theme Flair Bursts
      let fCount = 0;
      const scanBeatKey = activeScanners.get(rec.barKey);
      if (scanBeatKey) {
        const st = beatByKey.get(scanBeatKey);
        if (st && st.w >= 3) {
          const o = fCount * 8;
          flairData[o] = st.lx - w * 0.5;
          flairData[o + 1] = h * 0.5 - st.ly;
          flairData[o + 2] = st.h * 0.68;
          flairData[o + 3] = 1.0;
          flairData[o + 4] = prof.rim[0]; flairData[o + 5] = prof.rim[1]; flairData[o + 6] = prof.rim[2]; flairData[o + 7] = 5.0;
          fCount++;
        }
      }
      const flList = flairByBar.get(rec.barKey);
      if (flList && flList.length > 0) {
        for (let i = flList.length - 1; i >= 0; i--) {
          const fl = flList[i];
          fl.life -= dt * 2.5;
          if (fl.life <= 0) {
            flList.splice(i, 1);
          } else if (fCount < MAX_FLAIRS) {
            anyMoving = true;
            const liveB = beatByKey.get(fl.beatKey);
            if (liveB && liveB.w >= 3) { fl.lx = liveB.lx; fl.ly = liveB.ly; }
            const t = 1 - fl.life;
            const o = fCount * 8;
            flairData[o] = fl.lx - w * 0.5;
            flairData[o + 1] = h * 0.5 - fl.ly;
            flairData[o + 2] = fl.size * (0.7 + t * 2.1);
            flairData[o + 3] = fl.life;
            flairData[o + 4] = fl.r; flairData[o + 5] = fl.g; flairData[o + 6] = fl.b; flairData[o + 7] = fl.type;
            fCount++;
          }
        }
      }
      if (fCount > 0) {
        bgl.disable(bgl.DEPTH_TEST);
        bgl.blendFunc(bgl.SRC_ALPHA, bgl.ONE);
        bgl.useProgram(flairProg);
        bgl.uniform2f(fLoc.uRes, w, h);
        bgl.bindVertexArray(flairVao);
        bgl.bindBuffer(bgl.ARRAY_BUFFER, flairBuf);
        bgl.bufferSubData(bgl.ARRAY_BUFFER, 0, flairData.subarray(0, fCount * 8));
        bgl.drawArraysInstanced(bgl.TRIANGLE_STRIP, 0, 4, fCount);
      }

      // Blit straight into this .bar-visual's own child canvas (GPU-compositor locked -> ZERO scroll lag!)
      rec.ctx2d.clearRect(0, 0, rec.pw, rec.ph);
      rec.ctx2d.drawImage(offCanvas, 0, offCanvas.height - rec.ph, rec.pw, rec.ph, 0, 0, rec.pw, rec.ph);
    }
    bgl.disable(bgl.SCISSOR_TEST);
  }

  const settling = Math.abs(targetNx - smoothNx) > 0.003 || Math.abs(targetNy - smoothNy) > 0.003;
  if (dirtyFrames > 0) dirtyFrames--;
  const isAnimatedTheme = prof.id === 1 || prof.id === 2 || prof.id === 7 || prof.id === 8;
  if (audio.isPlaying || anyMoving || settling || dirtyFrames > 0 || (isAnimatedTheme && norm > 0 && ptr.active > 0.01)) {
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
    resizeWorldCanvas();
    if (depthPct > 0) wake(12);
  }, { passive: true });

  document.addEventListener('pointerover', (e) => {
    if (depthPct <= 0) return;
    const k = resolveBeatKeyFromTarget(e.target);
    if (k !== hoveredKey) { hoveredKey = k; wake(16); }
  }, true);
  document.addEventListener('pointerdown', (e) => {
    if (depthPct <= 0) return;
    const k = resolveBeatKeyFromTarget(e.target);
    if (k) { pressedKey = k; wake(16); }
  }, true);
  ['pointerup', 'pointercancel'].forEach((ev) => {
    document.addEventListener(ev, () => {
      if (pressedKey) { pressedKey = null; wake(16); }
    }, true);
  });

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
      structureDirty = true;
      wake(18);
    }
  });

  document.addEventListener('metronometrackbeat', (e) => {
    const d = e.detail || {};
    if (d.stopped) { clear3DPlayheads(); return; }
    trigger3DBeatPulse(d.trackIndex, d.bar, d.beat);
  });

  for (const ev of ['trackselectionchanged', 'barstructurechanged', 'historyapplied', 'appstatechange', 'editmodechanged']) {
    document.addEventListener(ev, () => {
      if (depthPct > 0) { structureDirty = true; wake(12); }
    });
  }
  AppState.subscribeMusicalMutations?.(() => {
    if (depthPct > 0) { structureDirty = true; wake(12); }
  });

  const tracksRoot = document.getElementById('all-tracks-wrapper');
  if (tracksRoot && typeof MutationObserver !== 'undefined') {
    const mo = new MutationObserver((mutations) => {
      if (depthPct <= 0) return;
      for (const m of mutations) {
        for (const n of m.addedNodes) {
          if (n.nodeType === 1 && !n.classList?.contains('d3-bar-gl-canvas')) {
            structureDirty = true;
            wake(12);
            return;
          }
        }
        if (m.removedNodes.length > 0) {
          structureDirty = true;
          wake(12);
          return;
        }
      }
    });
    mo.observe(tracksRoot, { childList: true, subtree: true });
  }
  if (tracksRoot && typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => {
      if (depthPct > 0 && !isSuppressed()) wake(10);
    });
    ro.observe(tracksRoot);
  }

  visualBus.subscribePointer(() => {
    gyroActive = false;
    if (depthPct > 0 && !isSuppressed()) wake(18);
  });
  visualBus.subscribeBeat(() => {
    if (depthPct > 0 && !isSuppressed()) wake(24);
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
    removeAllBarCanvases();
    return depthPct;
  }

  updateCompositorTilt(depthPct / 100);
  if (!initWebGL2()) {
    applyDepthCSS();
    return depthPct;
  }

  structureDirty = true;
  applyDepthCSS();
  sync3DBeatBlocks(true);
  wake(24);
  return depthPct;
}

export function set3DTiltLocked(locked) {
  tiltLocked = Boolean(locked);
  saveTiltLockPref(tiltLocked);
  applyDepthCSS();
  controlsApi?.sync(depthPct);
  if (depthPct > 0) {
    updateCompositorTilt(depthPct / 100);
    wake(14);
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
    getStats: () => ({
      engine: 'webgl2-per-bar-instanced',
      tracks: new Set(barRecords.map((v) => v.t)).size,
      bars: barRecords.length,
      beats: beatByKey.size,
      barCanvases: document.querySelectorAll('#all-tracks-wrapper .bar-visual > .d3-bar-gl-canvas').length,
      flair: getProfile(activeTheme).flair,
      zeroLagChildCanvas: true,
    }),
  };
}
